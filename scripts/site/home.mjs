import { escapeHtml } from "./markdown.mjs";
import { entryPath, summarise } from "./devlog.mjs";
import { progressBar, wavePath } from "./plan.mjs";

export function buildHomePage({ entries, waves, bugs, quality, shotCount, cards, links = {} }) {
  const latest = entries[entries.length - 1];
  const sliceTotal = waves.reduce((n, w) => n + w.total, 0);
  const sliceDone = waves.reduce((n, w) => n + w.done, 0);
  const wavesDone = waves.filter((w) => w.done === w.total).length;
  const fixed = bugs.filter((b) => b.bucket !== "open").length;
  const stats = [
    [`${sliceDone}/${sliceTotal}`, "slices shipped", "/plan/"],
    [`${wavesDone}/${waves.length}`, "waves complete", "/plan/"],
    [quality ? quality.passed : "n/a", "tests passing", "/quality/"],
    [`${fixed}/${bugs.length}`, "bugs fixed or mitigated", "/bugs/"],
  ]
    .map(([v, k, href]) => `<li><a class="stat" href="${href}"><strong>${v}</strong><span>${k}</span></a></li>`)
    .join("");
  const roadmap = waves
    .map(
      (w) => `<li class="card wave-card"><h3><a href="${wavePath(w.title)}">Wave ${w.number}: ${escapeHtml(w.name)}</a></h3>${progressBar(w.done, w.total, `Wave ${w.number} progress`)}<p class="muted small">${w.done} of ${w.total} slices${w.done === w.total ? " · complete" : ""}</p></li>`,
    )
    .join("");
  return {
    path: "/",
    title: "Home",
    description: "Superboard is a Kanban and Asana-style task app, built one vertical slice at a time on Cloudflare, with the whole build documented.",
    nav: { order: 0 },
    body: `<section class="hero"><div class="wrap hero-grid">
  <div>
    <p class="eyebrow">Built in the open, one slice at a time</p>
    <h1>Superboard</h1>
    <p class="lead">A Kanban and Asana-style task app on Cloudflare Workers, Hono, D1 and React, with real-time sync, and a complete record of how it was made.</p>
    <div class="cta">${links.app ? `<a class="btn btn-primary" href="${escapeHtml(links.app)}" rel="noopener noreferrer">Open the live app <span aria-hidden="true">↗</span></a><a class="btn" href="/gallery/">See the gallery</a>` : `<a class="btn btn-primary" href="/gallery/">See the app</a>`}<a class="btn" href="/devlog/">Read the devlog</a>${links.repo ? `<a class="btn btn-ghost" href="${escapeHtml(links.repo)}" rel="noopener noreferrer">Source on GitHub <span aria-hidden="true">↗</span></a>` : ""}</div>
  </div>
  <div class="shot"><img src="/assets/screenshots/board-kanban.png" alt="The Superboard kanban board with labelled cards in four columns" width="1680" height="960"></div>
</div></section>
<section class="section"><div class="wrap"><h2>At a glance</h2><ul class="stats">${stats}</ul>
<p class="muted small">Figures are read from the project's own docs and a recorded snapshot; ${quality ? `tests counted ${escapeHtml(quality.generatedAt)}` : "no test snapshot recorded"}.</p></div></section>
<section class="section"><div class="wrap"><h2>Roadmap</h2><ul class="grid wave-grid">${roadmap}</ul><p><a href="/plan/">Full plan: waves, epics and slices</a></p></div></section>
<section class="section"><div class="wrap"><h2>Latest from the devlog</h2>
<a class="card latest" href="${entryPath(latest.number)}"><span class="entry-n">Entry ${latest.number}</span><h3>${escapeHtml(latest.title)}</h3><p>${escapeHtml(summarise(latest, 260))}</p></a></div></section>
<section class="section"><div class="wrap"><h2>Explore</h2><ul class="grid">${cards}</ul><p class="muted small">${shotCount} screenshots, every one regenerated from the real app.</p></div></section>`,
    text: "Superboard Kanban Asana task app Cloudflare Workers Hono D1 React real-time sync roadmap latest devlog",
    headings: ["At a glance", "Roadmap", "Latest from the devlog", "Explore"],
  };
}
