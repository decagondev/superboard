// @vitest-environment jsdom
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildSite } from "./build.mjs";
import { parseRegisters } from "./devlog.mjs";
import { parseAdr, readAdrs } from "./engineering.mjs";
import { buildLinkRegistry, makeLinkResolver } from "./links.mjs";
import { renderMarkdown } from "./markdown.mjs";

// These tests build the whole site and run axe over every page; shared CI runners are slower than a laptop.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");
const registers = parseRegisters(read("docs/BUGS_AND_MITIGATIONS.md"));
const ADR_NUMBERS = readdirSync(resolve(ROOT, "docs/adr")).filter((f) => /^\d{4}-.+\.md$/.test(f)).map((f) => f.slice(0, 4)).sort();
const DOCS = ["docs/ARCHITECTURE.md", "docs/METHODOLOGY.md", "docs/TESTING.md", "docs/KNOWN_GAPS.md", "docs/DEPLOYMENT.md", ...readdirSync(resolve(ROOT, "docs/adr")).map((f) => `docs/adr/${f}`)];

describe("ADRs", () => {
  it("reads number, name, status and date, including from CRLF files", () => {
    const a = parseAdr("0009-x.md", "# ADR-0009: A Thing\r\n\r\n- **Status:** Accepted\r\n- **Date:** 2026-01-02\r\n");
    expect(a).toMatchObject({ number: "0009", name: "A Thing", status: "Accepted", date: "2026-01-02" });
  });
  it("finds every ADR in docs/adr, each with a status and a date", () => {
    const adrs = readAdrs(ROOT);
    expect(adrs.map((a) => a.number)).toEqual(ADR_NUMBERS);
    expect(ADR_NUMBERS.length).toBeGreaterThanOrEqual(7);
    expect(ADR_NUMBERS.map(Number)).toEqual(ADR_NUMBERS.map((_, i) => i + 1)); // numbered consecutively
    for (const a of adrs) {
      expect(a.status, a.file).toBeTruthy();
      expect(a.date, a.file).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });
});

describe("the engineering docs", () => {
  it("every relative link resolves to a page on the site (none silently become plain text)", () => {
    const resolveLink = makeLinkResolver(buildLinkRegistry(ROOT));
    const dead = [];
    for (const f of DOCS) {
      const dir = f.includes("/adr/") ? "adr/" : "";
      for (const [, href] of read(f).matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^(https?:|#|mailto:)/.test(href)) continue;
        if (/^(adr\/)?[A-Z_]+\.md|^\.\.?\//.test(href) === false && !href.endsWith(".md")) continue; // not a doc link
        const target = href.startsWith("../") ? href.slice(3) : dir && !href.startsWith("adr/") ? href : href;
        if (!resolveLink(target)) dead.push(`${f} -> ${href}`);
      }
    }
    expect(dead).toEqual([]);
  });

  it("every BUG-/RISK- id they mention exists in the register", () => {
    const known = new Set([...registers.bugs, ...registers.risks].map((r) => r.id));
    const missing = [];
    for (const f of DOCS) for (const [id] of read(f).matchAll(/\b(?:BUG|RISK)-\d+\b/g)) if (!known.has(id)) missing.push(`${f}: ${id}`);
    expect(missing).toEqual([]);
  });

  it("Known gaps mentions every open or pending item in the register", () => {
    const gaps = read("docs/KNOWN_GAPS.md");
    const unmentioned = [...registers.bugs, ...registers.risks].filter((r) => /open|pending/i.test(r.status) && !gaps.includes(r.id)).map((r) => r.id);
    expect(unmentioned).toEqual([]);
  });

  it("states the testing layer count it renders", () => {
    const layers = read("docs/TESTING.md").match(/^## \d+\. /gm)?.length;
    expect(layers).toBe(7);
  });

  it("renders checklist items as labelled static marks, not unlabelled inputs", () => {
    const { html } = renderMarkdown("- [ ] one\n- [x] two");
    expect(html).not.toContain("<input");
    expect(html).toContain('aria-label="to do"');
    expect(html).toContain('aria-label="done"');
  });
});

describe("code blocks", () => {
  it("are keyboard-focusable regions with escaped content", () => {
    const { html } = renderMarkdown("```bash\npnpm <x> && y\n```");
    expect(renderMarkdown("```\na\n```\n\n```\nb\n```").html).toContain("Code sample 2");
    expect(html).toContain('<pre tabindex="0" role="region" aria-label="Code sample 1 (bash)"><code class="language-bash">pnpm &lt;x&gt; &amp;&amp; y</code></pre>');
  });
});

describe("built engineering pages", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "superboard-eng-"));
    buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
  });
  const page = (p) => readFileSync(join(out, p, "index.html"), "utf8");

  it("has the four notes pages, the decisions index and one page per ADR", () => {
    for (const p of ["engineering", "engineering/process", "engineering/deployment", "engineering/testing", "engineering/known-gaps", "engineering/decisions"]) expect(page(p)).toContain("<h1>");
    for (const n of ADR_NUMBERS) expect(page(`engineering/decisions/${n}`)).toContain(`ADR-${n}`);
  });

  it("marks the current section in the sub-navigation and keeps ADRs under Decisions", () => {
    expect(page("engineering/testing")).toContain('<a href="/engineering/testing/" aria-current="page">Testing</a>');
    expect(page("engineering/decisions/0004")).toContain('<a href="/engineering/decisions/" aria-current="page">Decisions</a>');
  });

  it("links the architecture to the ADRs and the known gaps", () => {
    const html = page("engineering");
    expect(html).toContain('href="/engineering/decisions/0004/"');
    expect(html).toContain('href="/engineering/decisions/0005/"');
    expect(html).toContain('href="/engineering/known-gaps/"');
  });

  it("puts a single Engineering entry in the header and the search index", () => {
    expect(page("engineering").match(/<a href="\/engineering\/"[^>]*>Engineering<\/a>/g)?.length).toBe(1);
    const index = JSON.parse(readFileSync(join(out, "search-index.json"), "utf8"));
    expect(index.some((e) => e.url === "/engineering/known-gaps/")).toBe(true);
    expect(index.some((e) => e.url === "/engineering/decisions/0004/")).toBe(true);
  });
});
