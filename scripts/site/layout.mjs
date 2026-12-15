import { escapeHtml } from "./markdown.mjs";

export const SITE = {
  name: "Superboard",
  tagline: "A Kanban and Asana-style task app, built one vertical slice at a time on Cloudflare.",
};

/** Runs before first paint so the chosen theme never flashes. Dark is the default, like the app. */
export const THEME_BOOT = `try{var t=localStorage.getItem("superboard_site_theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;

/**
 * @param {{ title: string, description?: string, path: string, body: string, nav: {title:string,path:string,order:number}[], date: string, version: string, external?: {app?:string,repo?:string,releases?:string}, bodyClass?: string }} p
 */
export function renderDocument({ title, description, path, body, nav, date, version, external, bodyClass = "" }) {
  const full = path === "/" ? SITE.name : `${title} · ${SITE.name}`;
  const desc = description || SITE.tagline;
  const links = nav
    .map((n) => {
      const here = n.path === path || (n.path !== "/" && path.startsWith(n.path));
      return `<li><a href="${n.path}"${here ? ' aria-current="page"' : ""}>${escapeHtml(n.title)}</a></li>`;
    })
    .join("");
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(full)}</title>
<meta name="description" content="${escapeHtml(desc)}">
<meta name="color-scheme" content="dark light">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/site.css">
<script>${THEME_BOOT}</script>
</head>
<body class="${escapeHtml(bodyClass)}">
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="${SITE.name} home"><span class="brand-mark" aria-hidden="true"></span>${SITE.name}</a>
    <nav aria-label="Main"><ul class="nav-list">${links}</ul></nav>
    <div class="header-actions">
      ${external?.app ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(external.app)}" rel="noopener noreferrer">Open app <span aria-hidden="true">↗</span></a>` : ""}
      ${external?.repo ? `<a class="btn btn-ghost btn-sm" href="${escapeHtml(external.repo)}" rel="noopener noreferrer">GitHub <span aria-hidden="true">↗</span></a>` : ""}
      <button type="button" class="btn btn-ghost" id="search-open" aria-haspopup="dialog">Search <kbd aria-hidden="true">/</kbd></button>
      <button type="button" class="btn btn-ghost" id="theme-toggle" aria-pressed="false" aria-label="Light theme"><span aria-hidden="true" id="theme-icon">☀</span></button>
    </div>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <p><strong>${SITE.name}</strong> v${escapeHtml(version)} · built slice by slice, with every decision on the record.</p>
    ${external?.app || external?.repo ? `<p class="footer-links">${[external.app && `<a href="${escapeHtml(external.app)}" rel="noopener noreferrer">Live app</a>`, external.repo && `<a href="${escapeHtml(external.repo)}" rel="noopener noreferrer">GitHub repository</a>`, external.releases && `<a href="${escapeHtml(external.releases)}" rel="noopener noreferrer">Releases</a>`].filter(Boolean).join(" · ")}</p>` : ""}
    <p class="muted">Snapshot of the repository as of <time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time>. Generated from the project's own markdown and data, so it cannot drift from the code.</p>
  </div>
</footer>
<dialog id="search-dialog" aria-labelledby="search-title">
  <form method="dialog" class="search-form" role="search">
    <h2 id="search-title" class="visually-hidden">Search the site</h2>
    <label for="search-input" class="visually-hidden">Search</label>
    <input id="search-input" type="search" autocomplete="off" placeholder="Search the devlog, bugs, plan…" spellcheck="false">
    <button class="btn btn-ghost" value="close">Close</button>
  </form>
  <p id="search-status" class="muted" role="status" aria-live="polite"></p>
  <ul id="search-results" class="search-results"></ul>
</dialog>
<script type="module" src="/assets/site.js"></script>
</body>
</html>
`;
}
