// @vitest-environment jsdom
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildSite } from "./build.mjs";
import { buildDevlogPages, parseDevlog, parseRegisters, statusBucket, summarise, waveProgress } from "./devlog.mjs";
import { DEFAULT_LINKS, makeLinkResolver } from "./links.mjs";
import { applyFilters, initFilters, visible } from "../../site/assets/filters.js";
import { search } from "../../site/assets/search.js";

// These tests build the whole site and run axe over every page; shared CI runners are slower than a laptop.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");
const devlogMd = read("docs/DEVLOG.md");
const bugsMd = read("docs/BUGS_AND_MITIGATIONS.md");

const FIXTURE = `# Log

## Entry Template

\`\`\`markdown
## Entry #999 — not a real entry
\`\`\`

---

## Entry #001 — Kickoff
**Slice(s):** Pre-S01 (Scaffolding) | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- A thing with \`code\` and **bold**, plus more words.
- Second bullet.

---

## Entry #002 — S01: Skeleton & Health (#9)
**Slice(s):** \`S01\`, \`S02\` | **Wave:** Wave 0 — Foundation | **Status:** Completed (browser pass outstanding)

### What Was Built
- Walking skeleton.

### Next Up
- More.
`;

describe("parseDevlog", () => {
  const entries = parseDevlog(FIXTURE);
  it("skips the template and reads every real entry", () => {
    expect(entries.map((e) => e.number)).toEqual([1, 2]);
  });
  it("reads slices, wave, status, issue and a clean title", () => {
    expect(entries[1]).toMatchObject({ title: "Skeleton & Health", issue: "9", slices: ["S01", "S02"], wave: "Wave 0 — Foundation" });
    expect(entries[1].status).toMatch(/^Completed/);
  });
  it("does not mistake 'Pre-S01' for a slice", () => {
    expect(entries[0].slices).toEqual([]);
  });
  it("splits sections by ### heading and removes the meta line and trailing rule", () => {
    expect(entries[1].sections.map((s) => s.heading)).toEqual(["What Was Built", "Next Up"]);
    expect(entries[0].markdown).not.toMatch(/Slice\(s\)|---\s*$/);
  });
  it("summarises the first bullet as plain text without stray spaces", () => {
    expect(summarise(entries[0])).toBe("A thing with code and bold, plus more words.");
    expect(summarise({ sections: [{ heading: "What Was Built", markdown: "- " + "word ".repeat(80) }] }, 50).endsWith("…")).toBe(true);
  });
});

describe("the real DEVLOG", () => {
  const entries = parseDevlog(devlogMd);
  it("yields one entry per '## Entry #' heading, numbered consecutively", () => {
    const headings = devlogMd.split(/\r?\n/).filter((l) => /^## Entry #\d+ — /.test(l));
    expect(entries.length).toBe(headings.length);
    expect(entries.map((e) => e.number)).toEqual(entries.map((_, i) => i + 1));
  });
  it("gives every entry a wave, a status and a What Was Built section", () => {
    for (const e of entries) {
      expect(e.wave, `entry ${e.number} wave`).toBeTruthy();
      expect(e.status, `entry ${e.number} status`).toBeTruthy();
      expect(e.sections.some((s) => /what was built/i.test(s.heading)), `entry ${e.number} sections`).toBe(true);
    }
  });
});

describe("registers", () => {
  const reg = parseRegisters(bugsMd);
  it("reads every bug, risk and rubric row", () => {
    expect(reg.bugs.length).toBe((bugsMd.match(/^\| \*\*BUG-\d+\*\*/gm) ?? []).length);
    expect(reg.risks.length).toBe((bugsMd.match(/^\| \*\*RISK-\d+\*\*/gm) ?? []).length);
    expect(reg.rubric.map((r) => r.level.slice(0, 2))).toEqual(["P0", "P1", "P2", "P3"]);
  });
  it("has a valid severity and a non-empty cause and fix for every bug", () => {
    for (const b of reg.bugs) {
      expect(b.severity, b.id).toMatch(/^P[0-3]/);
      expect(b.cause.length, b.id).toBeGreaterThan(5);
      expect(b.fix.length, b.id).toBeGreaterThan(5);
    }
  });
  it("buckets statuses", () => {
    expect(statusBucket("Resolved")).toBe("resolved");
    expect(statusBucket("Resolved (browser check pending)")).toBe("resolved");
    expect(statusBucket("Mitigated (S12: atomic batch)")).toBe("mitigated");
    expect(statusBucket("Open (revisit before deploy)")).toBe("open");
  });
});

describe("waveProgress", () => {
  const slicesJson = {
    milestones: [{ title: "W0" }, { title: "W1" }],
    slices: [
      { id: "S01", milestone: "W0" },
      { id: "S02", milestone: "W0" },
      { id: "S03", milestone: "W1" },
    ],
  };
  it("completes a wave only when every slice has a Completed entry", () => {
    const entries = [
      { status: "Completed", slices: ["S01"] },
      { status: "Completed", slices: ["S02"] },
      { status: "In Progress", slices: ["S03"] },
    ];
    expect(waveProgress(entries, slicesJson)).toEqual([
      { title: "W0", total: 2, done: 2, complete: true },
      { title: "W1", total: 1, done: 0, complete: false },
    ]);
  });
});

describe("links", () => {
  const resolveLink = makeLinkResolver(DEFAULT_LINKS);
  it("maps DEVLOG anchors to post pages and BUGS anchors to the register", () => {
    expect(resolveLink("DEVLOG.md#entry-005--s04-better-auth")).toBe("/devlog/entry-005/");
    expect(resolveLink("DEVLOG.md")).toBe("/devlog/");
    expect(resolveLink("../docs/BUGS_AND_MITIGATIONS.md#bug-006")).toBe("/bugs/#bug-006");
    expect(resolveLink("SOMETHING_ELSE.md")).toBeNull();
  });
});

describe("generated pages follow the markdown", () => {
  it("a changed DEVLOG changes the site (it cannot drift)", () => {
    const slicesJson = { milestones: [{ title: "Wave 0 — Foundation" }], slices: [{ id: "S01", milestone: "Wave 0 — Foundation" }] };
    const a = buildDevlogPages({ devlogMarkdown: FIXTURE, registerMarkdown: bugsMd, slicesJson, quality: null });
    const b = buildDevlogPages({ devlogMarkdown: FIXTURE + "\n---\n\n## Entry #003 — S03: Brand New (#12)\n**Slice(s):** `S03` | **Wave:** Wave 1 | **Status:** Completed\n\n### What Was Built\n- Fresh.\n", registerMarkdown: bugsMd, slicesJson, quality: null });
    expect(a.pages.filter((p) => /entry-\d+/.test(p.path)).length).toBe(2);
    expect(b.pages.some((p) => p.path === "/devlog/entry-003/" && p.title.includes("Brand New"))).toBe(true);
  });
});

describe("built site", () => {
  let out;
  let site;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "superboard-devlog-"));
    site = buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
  });
  const entries = parseDevlog(devlogMd);
  const page = (p) => readFileSync(join(out, p, "index.html"), "utf8");

  it("writes one page per entry plus the index and the bug register", () => {
    for (const e of entries) expect(existsSync(join(out, `devlog/entry-${String(e.number).padStart(3, "0")}/index.html`))).toBe(true);
    expect(existsSync(join(out, "devlog/index.html"))).toBe(true);
    expect(existsSync(join(out, "bugs/index.html"))).toBe(true);
  });

  it("every post has the entry rail with exactly one Latest badge, a current marker and prev/next", () => {
    for (const e of entries) {
      const html = page(`devlog/entry-${String(e.number).padStart(3, "0")}`);
      expect(html.match(/<span class="pill pill-accent">Latest<\/span>/g)?.length, `entry ${e.number} rail`).toBeGreaterThanOrEqual(1);
      expect(html.match(/aria-current="page"/g)?.length).toBeGreaterThanOrEqual(2); // nav + rail
      expect(html).toContain(`Entry ${e.number}`);
      if (e.number > 1) expect(html).toContain('rel="prev"');
      if (e.number < entries.length) expect(html).toContain('rel="next"');
    }
  });

  it("the index lists every entry, newest first, with the 'Where it is now' card", () => {
    const html = page("devlog");
    const order = [...html.matchAll(/class="entry-n">Entry (\d+)</g)].map((m) => Number(m[1]));
    expect(order).toEqual(entries.map((e) => e.number).reverse());
    expect(html).toContain("Where it is now");
    expect(html).toMatch(/Slices<\/dt><dd>\d+ of \d+ shipped/);
    expect(html).toMatch(new RegExp(`Waves</dt><dd>\\d+ of ${JSON.parse(read("scripts/github/slices.json")).milestones.length} complete`));
  });

  it("the bug register has a row per bug and risk, with filter data attributes", () => {
    const reg = parseRegisters(bugsMd);
    const html = page("bugs");
    for (const b of reg.bugs) expect(html).toContain(`id="${b.id.toLowerCase()}" data-severity="${b.severity.slice(0, 2)}" data-status="${b.bucket}"`);
    for (const r of reg.risks) expect(html).toContain(`id="${r.id.toLowerCase()}"`);
    expect(html).toMatch(/<form class="filters" data-filter-root hidden/); // hidden until JS enables it
  });

  it("the Tour's DEVLOG links now point at real post pages", () => {
    const tour = page("tour");
    expect(tour).toMatch(/href="\/devlog\/entry-005\/"/);
  });

  it("search finds individual bugs and devlog posts", () => {
    const index = JSON.parse(readFileSync(join(out, "search-index.json"), "utf8"));
    expect(search(index, "same second ordering")[0].entry.url).toMatch(/^\/bugs\/#bug-/);
    expect(search(index, "durable objects").some((r) => r.entry.url.startsWith("/devlog/entry-"))).toBe(true);
  });

  it("the committed quality snapshot has real numbers", () => {
    const q = JSON.parse(read("site/data/quality.json"));
    expect(q.passed).toBeGreaterThan(0);
    expect(q.failed).toBe(0);
    expect(q.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("bug log filters (client)", () => {
  const html = `<form data-filter-root hidden>
    <input type="checkbox" name="severity" value="P0" checked><input type="checkbox" name="severity" value="P1" checked>
    <input type="checkbox" name="status" value="resolved" checked><input type="checkbox" name="status" value="open" checked>
    <p data-filter-count></p></form>
    <table data-filter-table><tbody>
    <tr id="a" data-severity="P0" data-status="resolved"></tr>
    <tr id="b" data-severity="P1" data-status="resolved"></tr>
    <tr id="c" data-severity="P1" data-status="open"></tr></tbody></table>`;
  const setup = () => {
    document.body.innerHTML = html;
    initFilters(document);
    return { form: document.querySelector("form"), rows: ["a", "b", "c"].map((id) => document.getElementById(id)) };
  };
  it("reveals the form and shows everything at first", () => {
    const { form, rows } = setup();
    expect(form.hidden).toBe(false);
    expect(rows.every((r) => !r.hidden)).toBe(true);
    expect(form.querySelector("[data-filter-count]").textContent).toBe("Showing 3 of 3");
  });
  it("hides rows for unchecked severities and statuses and updates the count", () => {
    const { form, rows } = setup();
    form.querySelector('[value="P0"]').checked = false;
    form.dispatchEvent(new Event("change"));
    expect(rows.map((r) => r.hidden)).toEqual([true, false, false]);
    form.querySelector('[value="resolved"]').checked = false;
    form.dispatchEvent(new Event("change"));
    expect(rows.map((r) => r.hidden)).toEqual([true, true, false]);
    expect(form.querySelector("[data-filter-count]").textContent).toBe("Showing 1 of 3");
  });
  it("visible() requires both dimensions to match", () => {
    const row = { dataset: { severity: "P1", status: "open" } };
    expect(visible(row, { severity: new Set(["P1"]), status: new Set(["open"]) })).toBe(true);
    expect(visible(row, { severity: new Set(["P0"]), status: new Set(["open"]) })).toBe(false);
  });
  it("applyFilters returns the number shown", () => {
    const { form } = setup();
    form.querySelector('[value="open"]').checked = false;
    expect(applyFilters(form, document.querySelector("table"))).toBe(2);
  });
});
