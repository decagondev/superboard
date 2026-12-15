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
const releases = JSON.parse(read("scripts/release/releases.json"));
const overrides = JSON.parse(read("scripts/release/changelog-overrides.json"));
const committed = read("CHANGELOG.md");
const gen = (over = {}) => buildChangelog({ slicesJson, entries, registerMarkdown, releases, overrides, ...over });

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
    expect(out).toContain(`[Unreleased]: https://github.com/decagondev/superboard/compare/v${releases[releases.length - 1].version}...HEAD`);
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
  it("is up to date with the committed CHANGELOG.md, and the version is a recorded release", () => {
    expect(gen()).toBe(committed);
    expect(releases.map((r) => r.version)).toContain(pkg.version);
    expect(committed).toContain(`## [${pkg.version}] - ${releases.find((r) => r.version === pkg.version).date}`);
  });
  it("lets a slice's changelog line be overridden when its user story over-promises", () => {
    expect(gen()).toMatch(/^- \*\*S35 Publish the Site\.\*\* A deployment path .*not published/m);
    expect(gen({ overrides: {} })).toMatch(/^- \*\*S35 Publish the Site\.\*\* The site online\./m);
  });
  it("never back-dates a slice finished after a release into it", () => {
    const earlier = [{ ...releases[0], through: "S33" }];
    const o = gen({ releases: earlier });
    const unreleased = o.split("## [Unreleased]")[1].split("## [0.1.0]")[0];
    const released = o.split("## [0.1.0]")[1];
    expect(unreleased).toMatch(/^- \*\*S34 /m);
    expect(released).not.toMatch(/^- \*\*S34 /m);
    expect(released).toMatch(/^- \*\*S33 /m);
  });
  it("files a bug found after the release (no slice) under Unreleased", () => {
    const unreleased = gen().split("## [Unreleased]")[1].split("## [0.1.0]")[0];
    expect(unreleased).toContain("**BUG-020**");
    expect(gen().split("## [0.1.0]")[1]).not.toContain("**BUG-020**");
  });
  it("splits several releases by the slice each one runs through, newest first", () => {
    const two = [{ version: "0.0.1", date: "2026-01-01", through: "S12" }, { version: "0.1.0", date: "2026-02-02", through: "S34" }];
    const o = gen({ releases: two });
    expect(o.indexOf("## [0.1.0]")).toBeLessThan(o.indexOf("## [0.0.1]"));
    const first = o.split("## [0.0.1]")[1].split("\n[")[0];
    expect(first).toMatch(/^- \*\*S12 /m);
    expect(first).not.toMatch(/^- \*\*S13 /m);
    expect(o.split("## [0.1.0]")[1].split("## [0.0.1]")[0]).toMatch(/^- \*\*S13 /m);
    expect(o).toContain("[0.0.1]: https://github.com/decagondev/superboard/releases/tag/v0.0.1");
  });
  it("files each bug under the release that contains the slice it was found in", () => {
    const early = [{ version: "0.0.1", date: "2026-01-01", through: "S10" }, { version: "0.1.0", date: "2026-02-02", through: "S34" }];
    const o = gen({ releases: early });
    const oldRelease = o.split("## [0.0.1]")[1];
    expect(oldRelease).toContain("**BUG-003**"); // found in S09
    expect(o.split("## [0.1.0]")[1].split("## [0.0.1]")[0]).not.toContain("**BUG-003**");
    expect(o.split("## [0.1.0]")[1].split("## [0.0.1]")[0]).toContain("**BUG-013**"); // found in S26
  });
  it("carries no attribution or tooling lines", () => {
    expect(committed).not.toMatch(/co-authored|generated with|claude|anthropic/i);
  });
});

describe("release notes", () => {
  const notes = buildReleaseNotes({ changelog: committed, version: pkg.version, screenshotUrl: "https://example.test/board.png" });
  it("has the screenshot, the counts, highlights and the known gaps taken from KNOWN_GAPS.md", () => {
    expect(notes).toContain("![The Superboard kanban board](https://example.test/board.png)");
    expect(notes).toMatch(/\*\*\d+ slices\*\* across \d+ waves? shipped, with \*\*\d+ bugs\*\*/);
    expect(notes).toContain("## Highlights");
    const bullets = knownGapsBullets(read("docs/KNOWN_GAPS.md"));
    expect(bullets.length).toBeGreaterThan(5);
    for (const b of bullets) expect(notes).toContain(b);
    expect(notes).not.toContain("(#known-issues)"); // anchors that only exist in CHANGELOG.md
  });
  it("counts what the changelog really lists", () => {
    const slices = (latestVersionSection(committed, pkg.version).match(/^- \*\*S\d+ /gm) ?? []).length;
    expect(notes).toContain(`**${slices} slices**`);
  });
  it("carries no attribution or tooling lines", () => {
    expect(notes).not.toMatch(/co-authored|generated with|claude|anthropic/i);
  });
  it("latestVersionSection returns only the requested release", () => {
    const multi = gen({ releases: [{ version: "0.0.1", date: "2026-01-01", through: "S12" }, { version: "0.1.0", date: "2026-02-02", through: "S34" }] });
    const section = latestVersionSection(multi, "0.1.0");
    expect(section).toContain("## [0.1.0]");
    expect(section).not.toContain("## [0.0.1]");
    expect(section).not.toContain("[Unreleased]:");
  });
  it("latestVersionSection fails loudly for a version that is not in the changelog", () => {
    expect(() => latestVersionSection(committed, "9.9.9")).toThrow(/no section for 9\.9\.9/);
  });
});

describe("release notes use each release's own highlights", () => {
  it("includes every highlight and the intro of the release being published, and only those", () => {
    const current = releases.find((r) => r.version === pkg.version);
    expect(current.highlights.length).toBeGreaterThanOrEqual(3);
    const notes = buildReleaseNotes({ changelog: committed, version: pkg.version, screenshotUrl: "u", release: current });
    for (const h of current.highlights) expect(notes).toContain(`- ${h}`);
    expect(notes).toContain(current.intro);
    for (const other of releases.filter((r) => r.version !== pkg.version)) for (const h of other.highlights) expect(notes).not.toContain(`- ${h}`);
  });
  it("can still rebuild the notes of an earlier release from its own record", () => {
    const first = releases[0];
    const notes = buildReleaseNotes({ changelog: committed, version: first.version, screenshotUrl: "u", release: first });
    expect(notes).toContain(`# Superboard v${first.version}`);
    for (const h of first.highlights) expect(notes).toContain(`- ${h}`);
    expect(notes).toMatch(/across 5 waves shipped/); // waves 0 to 4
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
