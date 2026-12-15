import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildSite } from "./build.mjs";
import { renderDocument } from "./layout.mjs";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const links = JSON.parse(readFileSync(resolve(ROOT, "site/data/links.json"), "utf8"));
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

describe("site/data/links.json", () => {
  it("holds https addresses for the live app, the repository, its releases and the site itself", () => {
    for (const k of ["app", "repo", "releases", "site"]) expect(links[k], k).toMatch(/^https:\/\/[^\s/]+\.[^\s]+$/);
    expect(links.repo).toBe("https://github.com/decagondev/superboard");
    expect(links.releases.startsWith(links.repo)).toBe(true);
  });
});

describe("links to the live app and the repository", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "superboard-links-"));
    buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
  });
  const pages = () => walk(out).filter((f) => f.endsWith(".html"));
  const anchors = (html) => [...html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)];

  it("every page has Open app and GitHub in the header and all three links in the footer", () => {
    for (const f of pages()) {
      const html = readFileSync(f, "utf8");
      expect(html, f).toContain(`<a class="btn btn-primary btn-sm" href="${links.app}" rel="noopener noreferrer">Open app`);
      expect(html, f).toContain(`<a class="btn btn-ghost btn-sm" href="${links.repo}" rel="noopener noreferrer">GitHub`);
      for (const [label, url] of [["Live app", links.app], ["GitHub repository", links.repo], ["Releases", links.releases]]) {
        expect(html, `${f} footer ${label}`).toContain(`<a href="${url}" rel="noopener noreferrer">${label}</a>`);
      }
    }
  });

  it("the home page leads with the live app and offers the source", () => {
    const home = readFileSync(join(out, "index.html"), "utf8");
    expect(home).toContain(`href="${links.app}" rel="noopener noreferrer">Open the live app`);
    expect(home).toContain(`href="${links.repo}" rel="noopener noreferrer">Source on GitHub`);
    expect(home.indexOf("Open the live app")).toBeLessThan(home.indexOf("Read the devlog"));
  });

  it("every external link on every page opens safely, and the arrow glyph is hidden from screen readers", () => {
    for (const f of pages()) {
      const html = readFileSync(f, "utf8");
      for (const [tag] of anchors(html)) expect(tag, `${f}: ${tag}`).toContain('rel="noopener noreferrer"');
      expect(html).not.toMatch(/Open app ↗/); // the arrow must sit in an aria-hidden span
    }
  });

  it("only points at the owner's own addresses (no stray third-party links in the chrome)", () => {
    const allowed = [links.app, links.repo, links.releases];
    const header = readFileSync(join(out, "index.html"), "utf8").split("<main")[0];
    for (const [, url] of anchors(header)) expect(allowed.some((a) => url.startsWith(a)), url).toBe(true);
  });
});

describe("renderDocument without addresses", () => {
  it("renders no external links rather than empty ones", () => {
    const html = renderDocument({ title: "T", path: "/", body: "<h1>x</h1>", nav: [], date: "2026-01-01", version: "0.0.0" });
    expect(html).not.toContain("Open app");
    expect(html).not.toContain("footer-links");
  });
});
