import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildSite } from "./build.mjs";
import { THEME_BOOT } from "./layout.mjs";
import { buildHeadersFile, contentSecurityPolicy, headersFor, parseHeaders, sha256Source } from "./headers.mjs";
import { APPROVAL_FLAG, checkApproval } from "./deploy.mjs";

// A public build plus a real deploy-script run: allow for slower CI runners.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const read = (p) => readFileSync(resolve(ROOT, p), "utf8");
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

describe("_headers parsing", () => {
  const rules = parseHeaders(buildHeadersFile());
  it("applies the global rule to every path and the asset rule on top", () => {
    const page = headersFor("/devlog/", rules);
    expect(page["X-Content-Type-Options"]).toBe("nosniff");
    expect(page["X-Frame-Options"]).toBe("DENY");
    expect(page["Cache-Control"]).toContain("must-revalidate");
    expect(headersFor("/assets/site.css", rules)["Cache-Control"]).toBe("public, max-age=3600");
    expect(headersFor("/search-index.json", rules)["Cache-Control"]).toBe("public, max-age=300");
  });
  it("parses comments, blank lines and CRLF", () => {
    expect(parseHeaders("# c\r\n/a/*\r\n  X-One: 1\r\n\r\n/b\r\n  X-Two: two: parts\r\n")).toEqual([
      { pattern: "/a/*", headers: { "X-One": "1" } },
      { pattern: "/b", headers: { "X-Two": "two: parts" } },
    ]);
    expect(headersFor("/a/x", parseHeaders("/a/*\n  X: 1\n"))).toEqual({ X: "1" });
    expect(headersFor("/b", parseHeaders("/a/*\n  X: 1\n"))).toEqual({});
  });
});

describe("the published site's Content-Security-Policy", () => {
  const csp = contentSecurityPolicy();
  it("is locked down: same-origin only, no plugins, no framing, no form posts", () => {
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'", "connect-src 'self'"]) expect(csp).toContain(d);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain("unsafe-eval");
  });
  it("allows exactly the one inline script (the theme boot) by hash", () => {
    expect(csp).toContain(sha256Source(THEME_BOOT));
    expect(sha256Source("a")).toBe(`'sha256-${createHash("sha256").update("a").digest("base64")}'`);
  });
});

describe("a build with issue links switched off", () => {
  let out;
  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), "superboard-public-"));
    const before = process.env.SITE_LINK_ISSUES;
    process.env.SITE_LINK_ISSUES = "0";
    try {
      buildSite({ root: ROOT, outDir: out, date: "2026-12-14" });
    } finally {
      if (before === undefined) delete process.env.SITE_LINK_ISSUES;
      else process.env.SITE_LINK_ISSUES = before;
    }
  });
  const pages = () => walk(out).filter((f) => f.endsWith(".html"));

  it("writes _headers into the output", () => {
    expect(readFileSync(join(out, "_headers"), "utf8")).toBe(buildHeadersFile());
  });

  it("every page's only inline script is the theme boot the CSP hash allows", () => {
    for (const f of pages()) {
      const inline = [...readFileSync(f, "utf8").matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      expect(inline, f).toEqual([THEME_BOOT]);
    }
  });

  it("uses nothing the CSP would block: no inline handlers, no <style> blocks, no third-party origins", () => {
    for (const f of pages()) {
      const html = readFileSync(f, "utf8");
      expect(html, f).not.toMatch(/\son[a-z]+="/);
      expect(html, f).not.toMatch(/<style[\s>]/);
      expect(html, f).not.toMatch(/<(script|link|img|iframe)[^>]+(?:src|href)="(?:https?:)?\/\//);
    }
  });

  it("can be built with no issue or board links, but still names the issues (the repository link in the chrome stays)", () => {
    for (const f of pages()) expect(readFileSync(f, "utf8"), f).not.toMatch(/href="https:\/\/github\.com\/[^"]*\/(issues|projects)\//);
    expect(readFileSync(join(out, "plan/wave-3/index.html"), "utf8")).toMatch(/<span>#27<\/span>/);
  });
});

describe("deployment configuration", () => {
  const strip = (s) => s.replace(/^\s*\/\/.*$/gm, "");
  const site = JSON.parse(strip(read("wrangler.site.jsonc")));
  const app = JSON.parse(strip(read("wrangler.jsonc")));
  it("is a separate, assets-only Worker for the built site", () => {
    expect(site.name).toBe("superboard-site");
    expect(site.name).not.toBe(app.name);
    expect(site.assets).toEqual({ directory: "./site-dist", not_found_handling: "404-page" });
    expect(site.main).toBeUndefined();
    for (const k of ["d1_databases", "r2_buckets", "durable_objects"]) expect(site[k]).toBeUndefined();
  });
  it("keeps the build output out of git", () => {
    expect(read(".gitignore")).toMatch(/^site-dist\/$/m);
  });
  it("has a deploy script that refuses to run without the owner's approval", () => {
    expect(checkApproval([], {}).ok).toBe(false);
    expect(checkApproval([APPROVAL_FLAG], {}).ok).toBe(true);
    expect(checkApproval([], { SITE_DEPLOY_APPROVED: "yes" }).ok).toBe(true);
    expect(checkApproval([], { SITE_DEPLOY_APPROVED: "true" }).ok).toBe(false);
    const run = spawnSync(process.execPath, ["scripts/site/deploy.mjs"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, SITE_DEPLOY_APPROVED: "" } });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("explicit go-ahead");
  });
});

describe("the site workflow", () => {
  const wf = read(".github/workflows/site.yml");
  it("deploys only on pushes to main and only when the owner has switched it on", () => {
    expect(wf).toContain("branches: [main]");
    expect(wf).not.toContain("pull_request");
    expect(wf).toContain("if: ${{ vars.SITE_DEPLOY_ENABLED == 'true' }}");
  });
  it("takes credentials from secrets and does not link the private Projects board", () => {
    expect(wf).toContain("${{ secrets.CLOUDFLARE_API_TOKEN }}");
    expect(wf).toContain("${{ secrets.CLOUDFLARE_ACCOUNT_ID }}");
    expect(wf).not.toMatch(/CLOUDFLARE_API_TOKEN:\s*[A-Za-z0-9_-]{20,}/);
    expect(wf).not.toContain("SITE_LINK_BOARD");
  });
  it("the PR workflow builds the site but never deploys", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("pnpm site:build");
    expect(ci).not.toContain("wrangler deploy");
  });
});
