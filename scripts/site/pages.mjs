// Page definitions. Each page is { path, title, description, body, text, headings, nav? }.
// Later slices add their own page modules here (devlog, bugs, plan, quality, gallery, notes).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { escapeHtml, renderMarkdown, stripHtml } from "./markdown.mjs";
import { DEFAULT_LINKS, makeLinkResolver } from "./links.mjs";
import { buildDevlogPages } from "./devlog.mjs";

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

/** @param {{ root: string, linkRegistry?: Record<string,string> }} ctx */
export function buildPages(ctx) {
  const { root, linkRegistry = DEFAULT_LINKS, quality = null } = ctx;
  const read = (f) => readFileSync(resolve(root, f), "utf8");
  const devlog = buildDevlogPages({
    devlogMarkdown: read("docs/DEVLOG.md"),
    registerMarkdown: read("docs/BUGS_AND_MITIGATIONS.md"),
    slicesJson: JSON.parse(read("scripts/github/slices.json")),
    quality,
    linkRegistry,
  });
  const content = [
    markdownPage({
      root,
      file: "docs/TOUR.md",
      path: "/tour/",
      title: "Tour",
      description: "Every screen of Superboard, captured from the real app.",
      nav: { order: 90 },
      linkRegistry,
    }),
    ...devlog.pages,
  ];

  const cards = content
    .filter((p) => p.nav)
    .sort((a, b) => a.nav.order - b.nav.order)
    .map(
      (p) =>
        `<li><a class="card" href="${p.path}"><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.description)}</p></a></li>`,
    )
    .join("");

  const home = {
    path: "/",
    title: "Home",
    description: "Superboard is a Kanban and Asana-style task app, built one vertical slice at a time on Cloudflare.",
    nav: { order: 0 },
    body: `<section class="hero"><div class="wrap hero-grid">
  <div>
    <p class="eyebrow">Built in the open, one slice at a time</p>
    <h1>Superboard</h1>
    <p class="lead">A Kanban and Asana-style task app on Cloudflare Workers, Hono, D1 and React, with real-time sync, and a complete record of how it was made.</p>
    <div class="cta"><a class="btn btn-primary" href="/tour/">Take the tour</a></div>
  </div>
  <div class="shot"><img src="/assets/screenshots/board-kanban.png" alt="The Superboard kanban board with labelled cards in four columns" width="1680" height="960"></div>
</div></section>
<section class="section"><div class="wrap">
  <h2>What is here</h2>
  <ul class="grid">${cards}</ul>
</div></section>`,
    text: "Superboard A Kanban and Asana-style task app on Cloudflare Workers, Hono, D1 and React, with real-time sync, and a complete record of how it was made.",
    headings: ["What is here"],
  };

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
