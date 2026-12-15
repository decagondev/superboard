// Page definitions. Each page is { path, title, description, body, text, headings, nav? }.
// Later slices add their own page modules here (devlog, bugs, plan, quality, gallery, notes).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { escapeHtml, renderMarkdown, stripHtml } from "./markdown.mjs";
import { buildLinkRegistry, makeLinkResolver } from "./links.mjs";
import { buildEngineeringPages } from "./engineering.mjs";
import { buildDevlogPages } from "./devlog.mjs";
import { buildPlanPages } from "./plan.mjs";
import { buildQualityPage } from "./quality.mjs";
import { buildGalleryPage } from "./gallery.mjs";
import { buildHomePage } from "./home.mjs";

const resolveImage = (src) => src.replace(/^(\.\/)?screenshots\//, "/assets/screenshots/");

function markdownPage({ root, file, path, title, description, nav, linkRegistry }) {
  const md = readFileSync(resolve(root, file), "utf8");
  const { html, headings } = renderMarkdown(md, { resolveLink: makeLinkResolver(linkRegistry), resolveImage });
  return {
    path,
    title,
    description,
    nav,
    body: `<div class="wrap page"><article class="prose">${html}</article></div>`,
    text: stripHtml(html),
    headings: headings.map((h) => h.text),
  };
}

/** @param {{ root: string, linkRegistry?: object, quality?: object|null, plan?: object|null, linkIssues?: boolean }} ctx */
export function buildPages(ctx) {
  const { root, quality = null, plan = null, linkIssues = true, linkBoard = false, links = {} } = ctx;
  const linkRegistry = ctx.linkRegistry ?? buildLinkRegistry(root);
  const read = (f) => readFileSync(resolve(root, f), "utf8");
  const slicesJson = JSON.parse(read("scripts/github/slices.json"));
  const index = JSON.parse(read("docs/screenshots/index.json"));
  const devlog = buildDevlogPages({
    devlogMarkdown: read("docs/DEVLOG.md"),
    registerMarkdown: read("docs/BUGS_AND_MITIGATIONS.md"),
    slicesJson,
    quality,
    linkRegistry,
  });
  const planPages = buildPlanPages({ slicesJson, plan, entries: devlog.entries, shots: index.shots, linkIssues, linkBoard });
  const content = [
    markdownPage({
      root,
      file: "docs/TOUR.md",
      path: "/tour/",
      title: "Tour",
      description: "A guided walk through every screen of Superboard, captured from the real app.",
      nav: { order: 60 },
      linkRegistry,
    }),
    ...devlog.pages,
    ...planPages.pages,
    ...buildEngineeringPages({ root, linkRegistry }).pages,
    buildQualityPage({ root, quality, bugs: devlog.registers.bugs }),
    buildGalleryPage({ root, index, entries: devlog.entries }),
  ];

  const cards = content
    .filter((p) => p.nav)
    .sort((a, b) => a.nav.order - b.nav.order)
    .map(
      (p) =>
        `<li><a class="card" href="${p.path}"><h3>${escapeHtml(p.nav.title ?? p.title)}</h3><p>${escapeHtml(p.description)}</p></a></li>`,
    )
    .join("");

  const home = buildHomePage({
    entries: devlog.entries,
    waves: planPages.waves,
    bugs: devlog.registers.bugs,
    quality,
    shotCount: index.shots.length,
    cards,
    links,
  });

  const notFound = {
    path: "/404.html",
    file: "404.html",
    title: "Page not found",
    description: "That page does not exist.",
    noindex: true,
    body: `<div class="wrap page"><h1>Page not found</h1><p class="lead">That page does not exist. Try the <a href="/">home page</a> or search with <kbd>/</kbd>.</p></div>`,
    text: "",
    headings: [],
  };

  return [home, ...content, notFound];
}

export const _test = { resolveImage };
