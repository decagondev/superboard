// Engineering notes: architecture, decisions (ADRs), process, testing strategy and known gaps,
// all rendered from the markdown in docs/.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { escapeHtml, renderMarkdown, stripHtml } from "./markdown.mjs";
import { makeLinkResolver } from "./links.mjs";

const resolveImage = (s) => s.replace(/^(\.\/)?screenshots\//, "/assets/screenshots/");

export const SECTIONS = [
  { path: "/engineering/", label: "How it works" },
  { path: "/engineering/decisions/", label: "Decisions" },
  { path: "/engineering/process/", label: "Process" },
  { path: "/engineering/deployment/", label: "Deployment" },
  { path: "/engineering/testing/", label: "Testing" },
  { path: "/engineering/known-gaps/", label: "Known gaps" },
];

const subnav = (current) =>
  `<nav class="subnav" aria-label="Engineering notes"><ul>${SECTIONS.map(
    (s) => `<li><a href="${s.path}"${s.path === current ? ' aria-current="page"' : ""}>${escapeHtml(s.label)}</a></li>`,
  ).join("")}</ul></nav>`;

export function parseAdr(file, markdown) {
  const title = /^# (.+)$/m.exec(markdown)?.[1] ?? file;
  const num = /^ADR-(\d+):\s*(.+)$/.exec(title);
  const meta = (k) => new RegExp(`^- \\*\\*${k}:\\*\\*\\s*(.+)$`, "m").exec(markdown)?.[1]?.trim() ?? "";
  return {
    file,
    number: num?.[1] ?? file.slice(0, 4),
    name: num?.[2] ?? title,
    status: meta("Status"),
    date: meta("Date"),
    markdown,
  };
}

export const adrPath = (a) => `/engineering/decisions/${a.number}/`;

export function readAdrs(root) {
  const dir = resolve(root, "docs/adr");
  return readdirSync(dir)
    .filter((f) => /^\d{4}-.+\.md$/.test(f))
    .sort()
    .map((f) => parseAdr(f, readFileSync(resolve(dir, f), "utf8")));
}

function docPage({ path, title, description, markdown, linkRegistry, lead, order, eyebrow = "Engineering" }) {
  const { html, headings } = renderMarkdown(markdown.replace(/\r\n/g, "\n").replace(/^# .+\n+/, ""), { resolveLink: makeLinkResolver(linkRegistry), resolveImage });
  return {
    path,
    title,
    description,
    nav: order ? { order, title: "Engineering" } : undefined,
    body: `<div class="wrap page"><p class="eyebrow">${escapeHtml(eyebrow)}</p><h1>${escapeHtml(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}${subnav(path.startsWith("/engineering/decisions/") ? "/engineering/decisions/" : path)}<article class="prose">${html}</article></div>`,
    text: stripHtml(html),
    headings: headings.map((h) => h.text),
  };
}

export function buildEngineeringPages({ root, linkRegistry }) {
  const read = (f) => readFileSync(resolve(root, f), "utf8");
  const adrs = readAdrs(root);
  const pages = [
    docPage({
      path: "/engineering/",
      title: "How it works",
      description: "The architecture: a modular vertical slice monolith on one Cloudflare Worker, with D1, R2 and Durable Objects.",
      markdown: read("docs/ARCHITECTURE.md"),
      linkRegistry,
      order: 45,
      lead: "A modular vertical slice monolith on a single Cloudflare Worker. Generated from <code>docs/ARCHITECTURE.md</code>.",
    }),
    docPage({
      path: "/engineering/process/",
      title: "Process",
      description: "How every slice was delivered: ticket, branch, tests, devlog, review and merge.",
      markdown: read("docs/METHODOLOGY.md"),
      linkRegistry,
      lead: "How work was planned and delivered. Generated from <code>docs/METHODOLOGY.md</code>.",
    }),
    docPage({
      path: "/engineering/deployment/",
      title: "Deployment",
      description: "What is deployed on Cloudflare, how it was set up and how to ship a change.",
      markdown: read("docs/DEPLOYMENT.md"),
      linkRegistry,
      lead: "Generated from <code>docs/DEPLOYMENT.md</code>.",
    }),
    docPage({
      path: "/engineering/testing/",
      title: "Testing strategy",
      description: "The testing layers, and the real bugs each one caught.",
      markdown: read("docs/TESTING.md"),
      linkRegistry,
      lead: "Seven layers, each there because a cheaper one could not see a certain kind of failure. Generated from <code>docs/TESTING.md</code>.",
    }),
    docPage({
      path: "/engineering/known-gaps/",
      title: "Known gaps",
      description: "What is unfinished, unverified or left out, stated plainly.",
      markdown: read("docs/KNOWN_GAPS.md"),
      linkRegistry,
      lead: "Generated from <code>docs/KNOWN_GAPS.md</code>.",
    }),
  ];

  const rows = adrs
    .map(
      (a) => `<li class="card"><a href="${adrPath(a)}"><span class="entry-n">ADR-${a.number}</span><h2 class="card-title">${escapeHtml(a.name)}</h2></a><p class="muted small">${escapeHtml(a.status)} · ${escapeHtml(a.date)}</p></li>`,
    )
    .join("");
  pages.push({
    path: "/engineering/decisions/",
    title: "Decisions",
    description: "Architecture decision records: what was decided, what else was considered, and the consequences.",
    body: `<div class="wrap page"><p class="eyebrow">Engineering</p><h1>Decisions</h1><p class="lead">Architecture decision records from <code>docs/adr/</code>: the context, the choice, the alternatives and the cost.</p>${subnav("/engineering/decisions/")}<ul class="grid">${rows}</ul></div>`,
    text: "Architecture decision records " + adrs.map((a) => a.name).join(" "),
    headings: [],
  });
  for (const a of adrs) {
    const page = docPage({
      path: adrPath(a),
      title: `ADR-${a.number}: ${a.name}`,
      description: `Architecture decision ${a.number}: ${a.name}`,
      markdown: a.markdown,
      linkRegistry,
      eyebrow: "Decision record",
    });
    pages.push(page);
  }
  return { pages, adrs };
}
