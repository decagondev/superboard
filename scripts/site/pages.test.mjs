// @vitest-environment jsdom
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PNG } from "pngjs";
import { buildSite } from "./build.mjs";
import { parseDevlog } from "./devlog.mjs";
import { buildPlanPages, buildPlanSnapshot, joinPlan } from "./plan.mjs";
import { AREAS, areaOf, gateSteps, smokeScripts, summariseByArea } from "./quality.mjs";
import { pngSize } from "./gallery.mjs";
import { summariseVitestJson } from "./snapshot.mjs";

// These tests build the whole site and run axe over every page; shared CI runners are slower than a laptop.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");
const slicesJson = JSON.parse(read("scripts/github/slices.json"));
const plan = JSON.parse(read("site/data/plan.json"));
const quality = JSON.parse(read("site/data/quality.json"));
const entries = parseDevlog(read("docs/DEVLOG.md"));
const index = JSON.parse(read("docs/screenshots/index.json"));

describe("buildPlanSnapshot", () => {
  const list = {
    items: [
      { title: "[S02] Second", status: "In Progress", labels: ["type:slice", "size:M", "priority:p1"], content: { number: 11, url: "https://x/11" } },
      { title: "[S01] First", status: "Done", labels: ["size:S"], content: { number: 10, url: "https://x/10" } },
      { title: "[EPIC E1] An epic", status: "Done", labels: ["type:epic"], content: { number: 1, url: "https://x/1" } },
      { title: "Something unrelated", status: "Todo", labels: [], content: { number: 99 } },
    ],
  };
  const snap = buildPlanSnapshot(list, { generatedAt: "2026-12-14" });
  it("keeps only plan items, epics first then slices in numeric order", () => {
    expect(snap.items.map((i) => i.id)).toEqual(["E1", "S01", "S02"]);
  });
  it("reads status, size, priority, number and a clean title", () => {
    expect(snap.items[2]).toMatchObject({ kind: "slice", number: 11, title: "Second", status: "In Progress", size: "M", priority: "p1" });
    expect(snap.items[0].kind).toBe("epic");
  });
});

describe("joinPlan", () => {
  const small = {
    milestones: [{ title: "Wave 0 — A", description: "d" }],
    epics: [{ id: "E1", wave: "Wave 0 — A", title: "[EPIC E1] E", goal: "g", slices: ["S01", "S02"] }],
    slices: [
      { id: "S01", title: "[S01] One", user_story: "u", acceptance_criteria: ["a"], size_label: "size:S", priority_label: "priority:p0" },
      { id: "S02", title: "[S02] Two", user_story: "u" },
    ],
  };
  it("treats a Completed devlog entry as shipped even if the board lags, and defaults to Todo", () => {
    const [w] = joinPlan({
      slicesJson: small,
      plan: { items: [{ id: "S01", status: "In Progress", number: 5 }] },
      entries: [{ number: 2, slices: ["S01"], status: "Completed" }],
    });
    expect(w.epics[0].slices.map((s) => [s.id, s.status, s.entry])).toEqual([["S01", "Done", 2], ["S02", "Todo", null]]);
    expect(w).toMatchObject({ total: 2, done: 1, number: 0, name: "A" });
  });
});

describe("the committed plan snapshot", () => {
  it("has every epic and slice of slices.json with a valid status and an issue number", () => {
    const byId = new Map(plan.items.map((i) => [i.id, i]));
    for (const e of slicesJson.epics) expect(byId.has(e.id), e.id).toBe(true);
    for (const s of slicesJson.slices) {
      const item = byId.get(s.id);
      expect(item, s.id).toBeDefined();
      expect(["Todo", "In Progress", "Done"]).toContain(item.status);
      expect(item.number).toBeGreaterThan(0);
    }
    expect(plan.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("plan pages", () => {
  const opts = { slicesJson, plan, entries, shots: index.shots };
  it("renders an overview and one page per wave, with every slice anchored", () => {
    const { pages, waves } = buildPlanPages(opts);
    expect(pages.map((p) => p.path)).toEqual(["/plan/", ...waves.map((w) => `/plan/wave-${w.number}/`)]);
    const html = pages.map((p) => p.body).join("\n");
    for (const s of slicesJson.slices) expect(html, s.id).toContain(`id="${s.id.toLowerCase()}"`);
  });
  it("links slices to GitHub issues, or shows plain numbers when linking is off", () => {
    const on = buildPlanPages({ ...opts, linkIssues: true }).pages[1].body;
    const off = buildPlanPages({ ...opts, linkIssues: false }).pages[1].body;
    expect(on).toMatch(/<a href="https:\/\/github\.com\/[^"]+\/issues\/\d+" rel="noopener noreferrer">#\d+<\/a>/);
    expect(off).not.toMatch(/github\.com\/[^"]+\/issues/);
    expect(off).toMatch(/<span>#\d+<\/span>/);
  });
  it("links the Projects board only when asked (the project is private)", () => {
    expect(buildPlanPages({ ...opts }).pages[0].body).not.toMatch(/github\.com\/users\/[^"]+\/projects/);
    expect(buildPlanPages({ ...opts, linkBoard: true }).pages[0].body).toMatch(/href="https:\/\/github\.com\/users\/[^"]+\/projects\/\d+"/);
  });
  it("progress bars expose their value to assistive tech", () => {
    const html = buildPlanPages(opts).pages[0].body;
    expect(html).toMatch(/role="progressbar" aria-label="Wave 0 progress" aria-valuemin="0" aria-valuemax="6" aria-valuenow="6"/);
  });
  it("links slices to their devlog entry and their screenshots", () => {
    const wave3 = buildPlanPages(opts).pages.find((p) => p.path === "/plan/wave-3/").body;
    expect(wave3).toMatch(/Devlog entry 20/);
    expect(wave3).toContain('href="/gallery/#list-view"');
  });
});

describe("quality", () => {
  it("assigns tests to areas, first match winning", () => {
    expect(areaOf("src/client/a11y-audit.test.tsx")).toBe("Accessibility (axe)");
    expect(areaOf("src/worker/realtime/room.test.ts")).toBe("Real-time sync");
    expect(areaOf("src/client/features/realtime/connection.test.ts")).toBe("Real-time sync");
    expect(areaOf("src/worker/modules/tasks/tasks.routes.test.ts")).toBe("API and data (Worker)");
    expect(areaOf("src/client/lib/toast.test.tsx")).toBe("Client UI");
    expect(areaOf("src/shared/utils/fractional-index.test.ts")).toBe("Shared logic");
    expect(areaOf("scripts/site/site.test.mjs")).toBe("Project site");
    expect(areaOf("elsewhere/x.test.ts")).toBe("Other");
    expect(AREAS.length).toBeGreaterThan(5);
  });
  it("sums files and tests per area in a stable order", () => {
    expect(summariseByArea([{ file: "src/shared/a.test.ts", tests: 3 }, { file: "src/client/b.test.ts", tests: 2 }, { file: "src/shared/c.test.ts", tests: 4 }])).toEqual([
      { name: "Client UI", files: 1, tests: 2 },
      { name: "Shared logic", files: 2, tests: 7 },
    ]);
  });
  it("reads the gate's steps and the smoke scripts from the repo, not from a copy", () => {
    expect(gateSteps(read("scripts/eval/gate.mjs"))).toEqual(["Typecheck (Client + Worker + Shared)", "Vitest Unit, Integration, Regression & Smoke Suite", "Production Worker + Client Build"]);
    const smoke = smokeScripts(ROOT);
    expect(smoke.map((s) => s.script).sort()).toEqual(["smoke:admin", "smoke:attachments", "smoke:realtime"]);
    for (const s of smoke) expect(s.summary.length).toBeGreaterThan(10);
  });
  it("the quality snapshot's areas add up to its totals", () => {
    expect(quality.areas.reduce((n, a) => n + a.tests, 0)).toBe(quality.total);
    expect(quality.areas.reduce((n, a) => n + a.files, 0)).toBe(quality.files);
  });
  it("summariseVitestJson maps absolute paths to repo-relative ones", () => {
    const json = { numTotalTests: 2, numPassedTests: 2, numFailedTests: 0, testResults: [{ name: "C:\\repo\\src\\shared\\a.test.ts", assertionResults: [{}, {}] }] };
    expect(summariseVitestJson(json, "C:\\repo").areas).toEqual([{ name: "Shared logic", files: 1, tests: 2 }]);
  });
});

describe("built pages", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "superboard-pages-"));
    buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
  });
  const page = (p) => readFileSync(join(out, p, "index.html"), "utf8");

  it("gallery shows every screenshot with its real pixel size, caption and slice", () => {
    const html = page("gallery");
    for (const s of index.shots) {
      const { width, height } = PNG.sync.read(readFileSync(resolve(ROOT, s.file)));
      expect(html).toContain(`id="${s.id}"`);
      expect(html).toContain(`src="/assets/screenshots/${s.id}.png" alt="${s.title.replace(/&/g, "&amp;")}" width="${width}" height="${height}"`);
      expect(html).toContain(s.caption.replace(/&/g, "&amp;"));
    }
  });
  it("pngSize rejects non-PNG data", () => {
    expect(() => pngSize(Buffer.from("not a png at all, definitely"))).toThrow(/PNG/);
  });
  it("home shows the four stat cards, a card per wave and the latest entry", () => {
    const html = page("").replace(/^/, "");
    const home = readFileSync(join(out, "index.html"), "utf8");
    expect(home.match(/class="stat"/g)?.length).toBe(4);
    expect(home.match(/class="card wave-card"/g)?.length).toBe(slicesJson.milestones.length);
    expect(home).toContain(`Entry ${entries[entries.length - 1].number}`);
    expect(home).toContain("tests passing");
    expect(html).toBeTypeOf("string");
  });
  it("quality lists the gate steps, areas and smoke scripts", () => {
    const html = page("quality");
    expect(html).toContain("Typecheck (Client + Worker + Shared)");
    expect(html).toContain("pnpm smoke:realtime");
    for (const a of quality.areas) expect(html).toContain(a.name);
  });
  it("the header navigation lists every top-level section in order", () => {
    const html = readFileSync(join(out, "index.html"), "utf8");
    const nav = [...html.matchAll(/<li><a href="(\/[^"]*)"/g)].map((m) => m[1]).slice(0, 8);
    expect(nav).toEqual(["/", "/devlog/", "/plan/", "/quality/", "/gallery/", "/engineering/", "/bugs/", "/tour/"]);
  });
});
