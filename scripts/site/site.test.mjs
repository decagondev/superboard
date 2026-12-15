// @vitest-environment jsdom
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { buildSite } from "./build.mjs";
import { renderMarkdown, stripHtml } from "./markdown.mjs";
import { makeLinkResolver } from "./links.mjs";
import { resolveFile } from "./dev.mjs";
import { search } from "../../site/assets/search.js";

// These tests build the whole site and run axe over every page; shared CI runners are slower than a laptop.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
let out;
let site;

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const htmlFiles = () => walk(out).filter((f) => f.endsWith(".html"));
const rel = (f) => f.slice(out.length).replace(/\\/g, "/");

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), "superboard-site-"));
  site = buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
});

describe("build output", () => {
  it("writes the pages, assets and a search index", () => {
    for (const f of ["index.html", "tour/index.html", "404.html", "assets/site.css", "assets/site.js", "assets/search.js", "search-index.json"])
      expect(existsSync(join(out, f)), f).toBe(true);
    expect(existsSync(join(out, "assets/screenshots/board-kanban.png"))).toBe(true);
  });

  it("is deterministic for the same inputs", () => {
    const again = mkdtempSync(join(tmpdir(), "superboard-site-"));
    buildSite({ root: ROOT, outDir: again, date: "2026-12-14" });
    expect(readFileSync(join(again, "tour/index.html"), "utf8")).toBe(readFileSync(join(out, "tour/index.html"), "utf8"));
    expect(readFileSync(join(again, "search-index.json"), "utf8")).toBe(readFileSync(join(out, "search-index.json"), "utf8"));
  });

  it("puts the snapshot date and version in every page footer", () => {
    for (const f of htmlFiles()) {
      const html = readFileSync(f, "utf8");
      expect(html, rel(f)).toContain('<time datetime="2026-12-14">2026-12-14</time>');
      expect(html).toMatch(/Superboard<\/strong> v\d+\.\d+\.\d+/);
    }
  });

  it("marks the current page in the navigation", () => {
    const tour = readFileSync(join(out, "tour/index.html"), "utf8");
    expect(tour).toMatch(/<a href="\/tour\/" aria-current="page">Tour<\/a>/);
    expect(readFileSync(join(out, "index.html"), "utf8")).toMatch(/<a href="\/" aria-current="page">Home<\/a>/);
  });

  it("keeps the 404 page out of the search index and navigation", () => {
    const index = JSON.parse(readFileSync(join(out, "search-index.json"), "utf8"));
    expect(index.map((e) => e.url)).not.toContain("/404.html");
    expect(site.nav.map((n) => n.path)).not.toContain("/404.html");
  });
});

describe("links", () => {
  it("every internal link, image and script resolves, including #anchors", () => {
    const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const problems = [];
    for (const f of htmlFiles()) {
      const html = readFileSync(f, "utf8");
      for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const url = m[1];
        if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) continue;
        const [path, hash] = url.split("#");
        const target = path ? resolveFile(path, out) : f;
        if (!target || !existsSync(target)) {
          problems.push(`${rel(f)} -> ${url} (missing file)`);
          continue;
        }
        if (hash && target.endsWith(".html") && !idsOf(readFileSync(target, "utf8")).has(hash))
          problems.push(`${rel(f)} -> ${url} (missing anchor)`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("never links to a repository markdown file", () => {
    for (const f of htmlFiles()) expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(/href="[^"]*\.md[#"]/);
  });
});

describe("structure and accessibility", () => {
  it("every page has a lang, a title, a skip link, landmarks and exactly one h1", () => {
    for (const f of htmlFiles()) {
      const html = readFileSync(f, "utf8");
      expect(html, rel(f)).toContain('<html lang="en"');
      expect(html).toMatch(/<title>[^<]+<\/title>/);
      expect(html).toContain('<a class="skip-link" href="#main">');
      expect(html).toContain('<main id="main"');
      expect(html).toContain('<nav aria-label="Main">');
      expect(html.match(/<h1[\s>]/g)?.length, `${rel(f)} h1 count`).toBe(1);
    }
  });

  it("passes axe (WCAG A/AA rules except contrast, which tokens.test.mjs covers) on every page", async () => {
    for (const f of htmlFiles()) {
      const html = readFileSync(f, "utf8");
      document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/i, "").replace(/<\/html>[\s\S]*$/i, "");
      document.documentElement.lang = "en";
      const results = await axe.run(document, {
        rules: { "color-contrast": { enabled: false } },
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
      });
      const found = results.violations.map((v) => `${rel(f)}: ${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(" | ")}`);
      expect(found).toEqual([]);
    }
  });

  it("images have alt text and the theme boot script runs before the stylesheet paints", () => {
    for (const f of htmlFiles()) {
      const html = readFileSync(f, "utf8");
      for (const img of html.match(/<img\b[^>]*>/g) ?? []) expect(img, rel(f)).toMatch(/\salt="[^"]+"/);
      expect(html.indexOf("superboard_site_theme")).toBeGreaterThan(-1);
      expect(html.indexOf("data-theme")).toBeLessThan(html.indexOf("<body"));
    }
  });
});

describe("markdown rendering", () => {
  it("gives headings stable GitHub-style ids and de-duplicates repeats", () => {
    const { html, headings } = renderMarkdown("# Same\n\n## Same\n\n## Other & more");
    expect(headings.map((h) => h.id)).toEqual(["same", "same-1", "other--more"]);
    expect(html).toContain('<h2 id="same-1">');
  });

  it("renders unmapped relative links as plain text and rewrites mapped ones", () => {
    const resolveLink = makeLinkResolver({ "DEVLOG.md": "/devlog/" });
    const { html } = renderMarkdown("[a](DEVLOG.md#x) and [b](OTHER.md) and [c](https://e.com) and [d](#top)", { resolveLink });
    expect(html).toContain('<a href="/devlog/#x">a</a>');
    expect(html).not.toContain("OTHER.md");
    expect(html).toContain('<a href="https://e.com" rel="noopener noreferrer">c</a>');
    expect(html).toContain('<a href="#top">d</a>');
  });

  it("wraps tables in a focusable scroll region and keeps header cells scoped", () => {
    const { html } = renderMarkdown("| A | B |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain('class="table-wrap" tabindex="0" role="region"');
    expect(html).toContain('<th scope="col">A</th>');
  });

  it("escapes generated attributes and strips tags for search text", () => {
    const { html } = renderMarkdown('![x "y"](a.png)');
    expect(html).toContain('alt="x &quot;y&quot;"');
    expect(stripHtml("<p>a &amp; <b>b</b></p><script>bad()</script>")).toBe("a & b");
  });
});

describe("search", () => {
  const index = [
    { title: "Devlog", url: "/devlog/", text: "Real-time sync with Durable Objects", headings: ["Entry 24"] },
    { title: "Bugs", url: "/bugs/", text: "Ordering ties in D1 timestamps", headings: [] },
    { title: "Tour", url: "/tour/", text: "Screenshots of every screen", headings: ["Real-time sync"] },
  ];
  it("requires every word to match and ranks titles above headings above body", () => {
    expect(search(index, "sync durable").map((r) => r.entry.url)).toEqual(["/devlog/"]);
    expect(search(index, "real-time").map((r) => r.entry.url)).toEqual(["/tour/", "/devlog/"]);
    expect(search(index, "bug")[0].entry.url).toBe("/bugs/");
  });
  it("returns nothing for an empty or unmatched query", () => {
    expect(search(index, "   ")).toEqual([]);
    expect(search(index, "zzzz")).toEqual([]);
  });
  it("finds content in the real built index", () => {
    const real = JSON.parse(readFileSync(join(out, "search-index.json"), "utf8"));
    expect(search(real, "kanban").length).toBeGreaterThan(0);
  });
});

describe("dev server file resolution", () => {
  it("serves directory indexes and refuses path traversal", () => {
    expect(resolveFile("/tour/", out)).toBe(join(out, "tour", "index.html"));
    for (const attack of ["/../package.json", "/%2e%2e/%2e%2e/package.json", "/..\\..\\package.json"]) {
      const file = resolveFile(attack, out);
      expect(file === null || file.startsWith(out), attack).toBe(true);
      expect(file).not.toBe(resolve(ROOT, "package.json"));
    }
  });
});
