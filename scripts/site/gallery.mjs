import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GROUPS } from "../docs/tour.mjs";
import { escapeHtml } from "./markdown.mjs";
import { entryPath } from "./devlog.mjs";

/** Width and height from a PNG's IHDR chunk, so images reserve their space before loading. */
export function pngSize(buffer) {
  if (buffer.length < 24 || buffer.toString("ascii", 1, 4) !== "PNG") throw new Error("Not a PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export function buildGalleryPage({ root, index, entries }) {
  const byId = Object.fromEntries(index.shots.map((s) => [s.id, s]));
  const entryBySlice = new Map(entries.flatMap((e) => e.slices.map((s) => [s, e])));
  const sections = GROUPS.map((g) => {
    const figs = g.ids
      .map((id) => {
        const s = byId[id];
        if (!s) return "";
        const { width, height } = pngSize(readFileSync(resolve(root, s.file)));
        const e = entryBySlice.get(s.slice);
        return `<figure class="gallery-item" id="${id}"><a href="/assets/screenshots/${id}.png" aria-label="Open the full-size ${escapeHtml(s.title)} screenshot"><img src="/assets/screenshots/${id}.png" alt="${escapeHtml(s.title)}" width="${width}" height="${height}" loading="lazy" decoding="async"></a><figcaption><strong>${escapeHtml(s.title)}</strong><span>${escapeHtml(s.caption)}</span><small class="muted">Slice ${s.slice}${e ? ` · <a href="${entryPath(e.number)}">Devlog entry ${e.number}</a>` : ""}</small></figcaption></figure>`;
      })
      .join("");
    return `<section aria-labelledby="g-${g.title.toLowerCase().replace(/\W+/g, "-")}"><h2 id="g-${g.title.toLowerCase().replace(/\W+/g, "-")}">${escapeHtml(g.title)}</h2><p class="muted">${escapeHtml(g.intro)}</p><div class="gallery">${figs}</div></section>`;
  }).join("");
  return {
    path: "/gallery/",
    title: "Gallery",
    description: "Every screen of Superboard, captured from the real production build with a repeatable tool.",
    nav: { order: 40 },
    body: `<div class="wrap page"><p class="eyebrow">${index.shots.length} screenshots</p><h1>Gallery</h1>
<p class="lead">Captured by <code>pnpm shots</code> from the production build with a fixed demo workspace and a frozen clock, so they can be regenerated whenever the UI changes. For a guided walk-through, see the <a href="/tour/">tour</a>.</p>
${sections}</div>`,
    text: "Gallery screenshots " + index.shots.map((s) => `${s.title} ${s.caption}`).join(" "),
    headings: GROUPS.map((g) => g.title),
    searchEntries: index.shots.map((s) => ({ title: `Screenshot: ${s.title}`, url: `/gallery/#${s.id}`, text: s.caption, headings: [] })),
  };
}
