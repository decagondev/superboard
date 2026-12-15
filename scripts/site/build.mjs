// Static site generator: repo markdown and data in, plain HTML/CSS/JS out (`site-dist/`).
// Deliberately dependency-light: Node built-ins plus `marked` (see docs/adr/0003).
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderDocument } from "./layout.mjs";
import { buildPages } from "./pages.mjs";
import { buildHeadersFile } from "./headers.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function snapshotDate(root) {
  if (process.env.SITE_DATE) return process.env.SITE_DATE;
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cs"], { cwd: root, encoding: "utf8" }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) return out;
  } catch {}
  return new Date().toISOString().slice(0, 10);
}

export function buildSite({ root = ROOT, outDir = resolve(root, "site-dist"), date = snapshotDate(root) } = {}) {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const qualityFile = resolve(root, "site/data/quality.json");
  const quality = existsSync(qualityFile) ? JSON.parse(readFileSync(qualityFile, "utf8")) : null;
  const planFile = resolve(root, "site/data/plan.json");
  const plan = existsSync(planFile) ? JSON.parse(readFileSync(planFile, "utf8")) : null;
  const linksFile = resolve(root, "site/data/links.json");
  const links = existsSync(linksFile) ? JSON.parse(readFileSync(linksFile, "utf8")) : {};
  const pages = buildPages({ root, quality, plan, links, linkIssues: process.env.SITE_LINK_ISSUES !== "0", linkBoard: process.env.SITE_LINK_BOARD === "1" });
  const nav = pages
    .filter((p) => p.nav)
    .sort((a, b) => a.nav.order - b.nav.order)
    .map((p) => ({ title: p.nav.title ?? p.title, path: p.path, order: p.nav.order }));

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  for (const p of pages) {
    const html = renderDocument({
      title: p.title,
      description: p.description,
      path: p.path,
      body: p.body,
      nav,
      date,
      version: pkg.version,
      external: links,
    });
    const file = p.file ?? join(p.path.replace(/^\//, ""), "index.html");
    const target = join(outDir, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
  }

  cpSync(resolve(root, "site/assets"), join(outDir, "assets"), { recursive: true });
  const shots = resolve(root, "docs/screenshots");
  if (existsSync(shots)) {
    mkdirSync(join(outDir, "assets/screenshots"), { recursive: true });
    for (const f of readdirSync(shots).filter((f) => f.endsWith(".png")))
      cpSync(join(shots, f), join(outDir, "assets/screenshots", f));
  }

  const searchIndex = pages
    .filter((p) => !p.noindex)
    .flatMap((p) => [
      { title: p.title, url: p.path, text: p.text.slice(0, 12000), headings: p.headings },
      ...(p.searchEntries ?? []),
    ]);
  writeFileSync(join(outDir, "search-index.json"), JSON.stringify(searchIndex));
  writeFileSync(join(outDir, "_headers"), buildHeadersFile());

  return { pages, nav, outDir, date };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { pages, outDir, date } = buildSite();
  console.log(`Built ${pages.length} pages into ${outDir} (snapshot ${date}).`);
}
