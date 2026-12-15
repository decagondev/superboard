import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildChangelog, buildReleaseNotes, collectRelease, describeGoal, knownGapsBullets, latestVersionSection } from "./release.mjs";
import { parseDevlog } from "../site/devlog.mjs";

const ROOT = resolve(__dirname, "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const slicesJson = JSON.parse(read("scripts/github/slices.json"));
const entries = parseDevlog(read("docs/DEVLOG.md"));
const registerMarkdown = read("docs/BUGS_AND_MITIGATIONS.md");
const pkg = JSON.parse(read("package.json"));
const committed = read("CHANGELOG.md");
const gen = (over = {}) => buildChangelog({ slicesJson, entries, registerMarkdown, version: "0.1.0", date: "2026-12-15", ...over });

describe("describeGoal", () => {
  it("turns a user story into the capability it describes", () => {
    expect(describeGoal("As a user, I want to sign up and log in securely so I can start.")).toBe("Sign up and log in securely.");
    expect(describeGoal("As a PM, I want a tabular List view, so that I can scan.")).toBe("A tabular List view.");
    expect(describeGoal("nonsense")).toBeNull();
  });
});

describe("the changelog", () => {
  const out = gen();
  it("follows Keep a Changelog: Unreleased first, then a dated version with Added, Fixed and Known issues", () => {
    expect(out.indexOf("## [Unreleased]")).toBeLessThan(out.indexOf("## [0.1.0] - 2026-12-15"));
    for (const h of ["### Added", "### Fixed", "### Known issues"]) expect(out).toContain(h);
    expect(out).toContain("[Unreleased]: https://github.com/decagondev/superboard/compare/v0.1.0...HEAD");
  });
  it("groups Added by wave and lists every shipped slice", () => {
    for (const w of slicesJson.milestones) {
      const shippedHere = collectRelease({ slicesJson, entries }).find((x) => x.title === w.title).slices.filter((s) => s.shipped);
      if (shippedHere.length) expect(out).toContain(`#### ${w.title}`);
      for (const s of shippedHere) expect(out, s.id).toMatch(new RegExp(`^- \\*\\*${s.id} `, "m"));
    }
  });
  it("lists every resolved or mitigated bug under Fixed", () => {
    const ids = [...registerMarkdown.matchAll(/^\| \*\*(BUG-\d+)\*\*/gm)].map((m) => m[1]);
    for (const id of ids) expect(out, id).toContain(`- **${id}**`);
  });
  it("never claims a slice without a Completed devlog entry: it is Planned instead", () => {
    const fewer = entries.filter((e) => !e.slices.includes("S10"));
    const o = gen({ entries: fewer });
    expect(o).not.toMatch(/^- \*\*S10 /m);
    expect(o.split("### Planned")[1].split("## [0.1.0]")[0]).toContain("**S10**");
  });
  it("is up to date with the committed CHANGELOG.md, and the version matches package.json", () => {
    const date = /## \[0\.1\.0\] - (\d{4}-\d{2}-\d{2})/.exec(committed)?.[1];
    expect(date).toBeTruthy();
    expect(gen({ date })).toBe(committed);
    expect(committed).toContain(`## [${pkg.version}]`);
  });
  it("carries no attribution or tooling lines", () => {
    expect(committed).not.toMatch(/co-authored|generated with|claude|anthropic/i);
  });
});

describe("release notes", () => {
  const notes = buildReleaseNotes({ changelog: committed, version: pkg.version, screenshotUrl: "https://example.test/board.png" });
  it("has the screenshot, the counts, highlights and the known gaps taken from KNOWN_GAPS.md", () => {
    expect(notes).toContain("![The Superboard kanban board](https://example.test/board.png)");
    expect(notes).toMatch(/\*\*\d+ slices\*\* across 5 waves shipped, with \*\*\d+ bugs\*\*/);
    expect(notes).toContain("## Highlights");
    const bullets = knownGapsBullets(read("docs/KNOWN_GAPS.md"));
    expect(bullets.length).toBeGreaterThan(5);
    for (const b of bullets) expect(notes).toContain(b);
    expect(notes).toContain("Nothing is deployed");
    expect(notes).not.toContain("(#known-issues)"); // anchors that only exist in CHANGELOG.md
  });
  it("counts what the changelog really lists", () => {
    const slices = (committed.match(/^- \*\*S\d+ /gm) ?? []).length;
    expect(notes).toContain(`**${slices} slices**`);
  });
  it("carries no attribution or tooling lines", () => {
    expect(notes).not.toMatch(/co-authored|generated with|claude|anthropic/i);
  });
  it("latestVersionSection fails loudly for a version that is not in the changelog", () => {
    expect(() => latestVersionSection(committed, "9.9.9")).toThrow(/no section for 9\.9\.9/);
  });
});

describe("release checklist", () => {
  const checklist = read("docs/RELEASE_CHECKLIST.md");
  it("names only commands that exist", () => {
    for (const [, script] of checklist.matchAll(/`pnpm ([a-z:]+)/g)) expect(pkg.scripts[script], `pnpm ${script}`).toBeDefined();
  });
  it("covers the tag, the release and the rule about published tags", () => {
    expect(checklist).toContain("git tag -a");
    expect(checklist).toContain("gh release create");
    expect(checklist).toMatch(/never move or delete a published tag|Do not move or delete a published tag/i);
  });
});
