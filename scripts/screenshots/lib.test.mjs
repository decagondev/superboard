import { describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { comparePng } from "./compare.mjs";
import { DATE_KEYS, VIEWPORTS, frozenTime, outputName, parseArgs, pinDates, pinnedDate, selectShots, validateManifest } from "./lib.mjs";
import { locate } from "./steps.mjs";
import manifest from "./manifest.json" with { type: "json" };

const shot = (over = {}) => ({
  id: "a-shot",
  title: "A shot",
  caption: "What it shows.",
  slice: "S07",
  steps: [{ goto: "/" }],
  ...over,
});
const base = (shots = [shot()]) => ({ today: "2026-12-14", shots });

function png(w, h, paint = () => [20, 30, 40, 255]) {
  const p = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [r, g, b, a] = paint(x, y);
      p.data[i] = r; p.data[i + 1] = g; p.data[i + 2] = b; p.data[i + 3] = a;
    }
  return PNG.sync.write(p);
}

describe("screenshot manifest validation (S26)", () => {
  it("accepts the shipped manifest", () => {
    expect(validateManifest(manifest)).toEqual([]);
  });

  it("requires a date and at least one shot", () => {
    expect(validateManifest(null)).toEqual(["manifest must be an object"]);
    expect(validateManifest({ today: "soon", shots: [shot()] })).toContain("`today` must be YYYY-MM-DD");
    expect(validateManifest({ today: "2026-12-14", shots: [] })).toContain("`shots` must be a non-empty array");
  });

  it("rejects bad ids, duplicates and missing text", () => {
    const errs = validateManifest(base([shot({ id: "Bad_Id" }), shot({ id: "dupe" }), shot({ id: "dupe" }), shot({ id: "no-text", title: " ", caption: "" })]));
    expect(errs.some((e) => e.includes("kebab-case"))).toBe(true);
    expect(errs.some((e) => e.includes("duplicate id"))).toBe(true);
    expect(errs.some((e) => e.includes("title is required"))).toBe(true);
    expect(errs.some((e) => e.includes("caption is required"))).toBe(true);
  });

  it("validates slice, viewport, theme, scale, clip and steps", () => {
    const errs = validateManifest(base([shot({ slice: "7", viewport: "huge", theme: "blue", scale: 3, clip: 5, steps: [{ goto: "/", click: "x" }, {}] })]));
    expect(errs.join("\n")).toMatch(/slice must look like S07/);
    expect(errs.join("\n")).toMatch(/unknown viewport "huge"/);
    expect(errs.join("\n")).toMatch(/theme must be dark or light/);
    expect(errs.join("\n")).toMatch(/scale must be 1 or 2/);
    expect(errs.join("\n")).toMatch(/clip must be a CSS selector/);
    expect(errs.filter((e) => e.includes("exactly one step kind")).length).toBe(2);
    expect(validateManifest(base([shot({ steps: [] })])).join()).toMatch(/steps must be a non-empty array/);
  });
});

describe("companion window and new step kinds (S28)", () => {
  const companionShot = (over = {}) =>
    shot({
      as: "ada",
      companion: { as: "grace", setup: [{ goto: "/" }], act: [{ press: "Enter" }] },
      then: [{ waitFor: "text=New" }],
      ...over,
    });

  it("accepts a well-formed companion shot and the new step kinds", () => {
    expect(validateManifest(base([companionShot()]))).toEqual([]);
    for (const step of [{ focus: "#a" }, { upload: { target: "input", files: "x.png" } }, { failRoute: { pattern: "**/api/**" } }, { fulfillRoute: { pattern: "**/api/**", json: {} } }]) {
      expect(validateManifest(base([shot({ steps: [step] })]))).toEqual([]);
    }
  });

  it("rejects a companion that is the same user, has no steps, or no 'then' wait", () => {
    expect(validateManifest(base([companionShot({ companion: { as: "ada", setup: [{ goto: "/" }], act: [{ press: "A" }] } })])).join()).toMatch(/different user/);
    expect(validateManifest(base([companionShot({ companion: { as: "grace", setup: [], act: [{ press: "A" }] } })])).join()).toMatch(/companion\.setup must be a non-empty/);
    expect(validateManifest(base([companionShot({ companion: { as: "bob", setup: [{ goto: "/" }], act: [{ press: "A" }] } })])).join()).toMatch(/companion\.as must be ada or grace/);
    expect(validateManifest(base([companionShot({ then: undefined })])).join()).toMatch(/needs `then` steps/);
    expect(validateManifest(base([companionShot({ companion: { as: "grace", setup: [{ goto: "/" , press: "x" }], act: [{ press: "A" }] } })])).join()).toMatch(/exactly one step kind/);
  });
});

describe("screenshot tool helpers (S26)", () => {
  it("names files after the id and freezes time at noon UTC on the manifest day", () => {
    expect(outputName({ id: "task-drawer" })).toBe("task-drawer.png");
    expect(frozenTime(base()).toISOString()).toBe("2026-12-14T12:00:00.000Z");
  });

  it("selects shots by id and rejects typos instead of capturing nothing", () => {
    const m = base([shot({ id: "one" }), shot({ id: "two" })]);
    expect(selectShots(m, []).map((s) => s.id)).toEqual(["one", "two"]);
    expect(selectShots(m, ["two"]).map((s) => s.id)).toEqual(["two"]);
    expect(() => selectShots(m, ["tow"])).toThrow(/Unknown shot id\(s\): tow/);
  });

  it("parses CLI arguments and refuses unknown flags", () => {
    expect(parseArgs([])).toMatchObject({ only: [], list: false, reuse: false, keepServer: false, noBuild: false });
    expect(parseArgs(["--no-build"]).noBuild).toBe(true);
    expect(parseArgs(["--only", "a, b", "--list", "--reuse", "--keep-server"])).toMatchObject({ only: ["a", "b"], list: true, reuse: true, keepServer: true });
    expect(parseArgs(["--only=x,y"]).only).toEqual(["x", "y"]);
    expect(() => parseArgs(["--wat"])).toThrow(/Unknown argument/);
  });

  it("offers the viewports the docs need", () => {
    expect(Object.keys(VIEWPORTS)).toEqual(expect.arrayContaining(["desktop", "wide", "tall", "laptop", "tablet", "mobile"]));
    expect(VIEWPORTS.mobile.width).toBeLessThan(500);
  });

  it("builds locators from every supported description and rejects unknown ones", () => {
    const calls = [];
    const chain = (name) => (...a) => { calls.push([name, ...a]); return { nth: (n) => ({ picked: n }) }; };
    const page = { locator: chain("locator"), getByRole: chain("role"), getByLabel: chain("label"), getByPlaceholder: chain("placeholder"), getByText: chain("text") };
    expect(locate(page, "css=a")).toBeDefined();
    expect(locate(page, { role: "button", name: "Save", nth: 2 })).toEqual({ picked: 2 });
    expect(locate(page, { label: "Email" })).toEqual({ picked: 0 });
    expect(locate(page, { placeholder: "x" })).toEqual({ picked: 0 });
    expect(locate(page, { text: "Hi" })).toEqual({ picked: 0 });
    expect(locate(page, { selector: ".x" })).toEqual({ picked: 0 });
    expect(calls.map((c) => c[0])).toEqual(["locator", "role", "label", "placeholder", "text", "locator"]);
    expect(() => locate(page, {})).toThrow(/Cannot locate/);
  });
});

describe("visual comparison (S26)", () => {
  it("treats identical images as the same", () => {
    const a = png(200, 100);
    expect(comparePng(a, a)).toMatchObject({ same: true, diffPixels: 0 });
  });

  it("ignores a few anti-aliasing pixels but catches real changes", () => {
    const a = png(400, 300);
    const noisy = png(400, 300, (x, y) => (y === 5 && x < 4 ? [200, 220, 240, 255] : [20, 30, 40, 255]));
    const noise = comparePng(a, noisy);
    expect(noise.diffPixels).toBeGreaterThan(0);
    expect(noise.same).toBe(true);

    const changed = png(400, 300, (x, y) => (x > 100 && x < 300 && y > 100 && y < 200 ? [255, 255, 255, 255] : [20, 30, 40, 255]));
    expect(comparePng(a, changed).same).toBe(false);
  });

  it("always reports a size change as different", () => {
    expect(comparePng(png(100, 100), png(100, 101))).toMatchObject({ same: false, reason: "size changed" });
  });
});

describe("pinDates", () => {
  const iso = "2026-12-14T10:00:00.000Z";
  it("sets every timestamp field, at any depth, and touches nothing else", () => {
    const body = { users: [{ id: "u1", name: "Ada", createdAt: "2026-12-15T01:02:03.000Z", nested: { updatedAt: 123, note: "createdAt" } }], total: 1, expiresAt: "2030-01-01T00:00:00Z", joinedAt: 5 };
    expect(pinDates(body, iso)).toEqual({ users: [{ id: "u1", name: "Ada", createdAt: iso, nested: { updatedAt: iso, note: "createdAt" } }], total: 1, expiresAt: iso, joinedAt: iso });
  });
  it("leaves null, booleans, numbers under other keys and non-objects alone, and does not mutate its input", () => {
    const body = { createdAt: null, disabled: false, size: 10, list: [1, "x", null] };
    const copy = JSON.parse(JSON.stringify(body));
    expect(pinDates(body, iso)).toEqual({ createdAt: null, disabled: false, size: 10, list: [1, "x", null] });
    expect(body).toEqual(copy);
    expect(pinDates("plain", iso)).toBe("plain");
    expect(pinDates(null, iso)).toBeNull();
  });
  it("knows exactly which keys are timestamps", () => {
    expect([...DATE_KEYS].sort()).toEqual(["createdAt", "expiresAt", "joinedAt", "updatedAt"]);
  });
  it("pins to two hours before the frozen clock, so a pinned time reads \"2h ago\"", () => {
    const m = { today: "2026-12-14" };
    expect(frozenTime(m).getTime() - new Date(pinnedDate(m)).getTime()).toBe(2 * 3600_000);
  });
  it("is an accepted step kind, and the admin shots in the manifest are valid", () => {
    expect(validateManifest({ today: "2026-12-14", shots: [{ id: "a-shot", title: "T", caption: "C", slice: "S01", steps: [{ pinDates: "**/api/x" }] }] })).toEqual([]);
    expect(manifest.shots.filter((s) => s.as === "admin").length).toBeGreaterThanOrEqual(5);
  });
});

describe("fixtures", () => {
  it("every file the manifest uploads exists, and none is a document that is edited as the project grows", async () => {
    const { existsSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const uploads = manifest.shots.flatMap((s) => s.steps.filter((st) => st.upload).flatMap((st) => st.upload.files));
    expect(uploads.length).toBeGreaterThan(0);
    for (const f of uploads) {
      expect(existsSync(resolve(__dirname, "../..", f)), f).toBe(true);
      expect(f, `${f}: an upload shows its size in the image, so it must be a fixed file`).not.toMatch(/^docs\/[A-Z_]+\.md$|CHANGELOG|README/);
    }
  });
});
