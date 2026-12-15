import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, buildTour, githubSlug, parseDevlog, validateGroups } from "./tour.mjs";

const read = (p) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const index = JSON.parse(read("docs/screenshots/index.json"));
const devlog = parseDevlog(read("docs/DEVLOG.md"));

describe("githubSlug", () => {
  it("matches GitHub's anchors for DEVLOG headings", () => {
    expect(githubSlug("Entry #005 — S04: Better Auth + D1 Session Middleware & Auth UI (#12)")).toBe(
      "entry-005--s04-better-auth--d1-session-middleware--auth-ui-12",
    );
    expect(githubSlug("When things go wrong")).toBe("when-things-go-wrong");
  });
});

describe("parseDevlog", () => {
  it("maps slices to their entry number, title and anchor", () => {
    expect(devlog.S04).toMatchObject({ entry: "005", title: "Better Auth + D1 Session Middleware & Auth UI" });
    expect(devlog.S25.entry).toBe("026");
  });
  it("skips headings without a slice", () => {
    expect(parseDevlog("## Entry #001 — Project Kickoff\n")).toEqual({});
  });
});

describe("validateGroups", () => {
  it("accepts the real groups against the real index", () => {
    expect(validateGroups(index)).toEqual([]);
  });
  it("reports unknown, duplicated and missing shots", () => {
    const small = { shots: [{ id: "a" }, { id: "b" }] };
    const errors = validateGroups(small, [{ title: "G", ids: ["a", "a", "zzz"] }]);
    expect(errors.join("\n")).toMatch(/unknown shot "zzz"/);
    expect(errors.join("\n")).toMatch(/more than one place/);
    expect(errors.join("\n")).toMatch(/"b" is not in any tour group/);
  });
});

describe("the committed tour", () => {
  const { markdown, errors } = buildTour(index, devlog);

  it("builds without errors", () => expect(errors).toEqual([]));

  it("embeds every screenshot exactly once, with its caption", () => {
    for (const s of index.shots) {
      expect(markdown.split(`(screenshots/${s.id}.png)`).length - 1).toBe(1);
      expect(markdown).toContain(s.caption);
    }
  });

  it("references a DEVLOG entry for every screenshot's slice", () => {
    for (const s of index.shots) expect(devlog[s.slice], `no DEVLOG entry for ${s.slice}`).toBeDefined();
  });

  it("links only to anchors that exist in the DEVLOG", () => {
    const devlogHeadings = new Set(
      read("docs/DEVLOG.md")
        .split(/\r?\n/)
        .filter((l) => l.startsWith("## "))
        .map((l) => githubSlug(l.replace(/^## /, ""))),
    );
    for (const [, anchor] of markdown.matchAll(/DEVLOG\.md#([^)]+)\)/g)) expect(devlogHeadings.has(anchor)).toBe(true);
  });

  it("is up to date with docs/TOUR.md", () => {
    expect(read("docs/TOUR.md").replace(/\r\n/g, "\n")).toBe(markdown);
  });

  it("is linked from the README", () => {
    expect(read("README.md")).toContain("docs/TOUR.md");
  });
});

describe("screenshot files", () => {
  it("exist and stay within the size budget", () => {
    let total = 0;
    for (const s of index.shots) {
      const file = resolve(__dirname, "../..", s.file);
      expect(existsSync(file), s.file).toBe(true);
      const size = statSync(file).size;
      expect(size, `${s.file} is ${size} bytes`).toBeLessThan(200_000);
      total += size;
    }
    expect(total).toBeLessThan(2_500_000);
  });
  it("every group has at least one shot", () => {
    for (const g of GROUPS) expect(g.ids.length).toBeGreaterThan(0);
  });
});
