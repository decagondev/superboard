// Turns docs/DEVLOG.md and docs/BUGS_AND_MITIGATIONS.md into structured data and site pages.
import { Marked } from "marked";
import { escapeHtml, renderInline, renderMarkdown, stripHtml } from "./markdown.mjs";
import { makeLinkResolver } from "./links.mjs";

export const pad = (n) => String(n).padStart(3, "0");
export const entryPath = (n) => `/devlog/entry-${pad(n)}/`;

/** Entries are `## Entry #NNN — Title` blocks; everything above the first one (the template) is skipped. */
export function parseDevlog(markdown) {
  const lines = markdown.split(/\r?\n/);
  const starts = [];
  let fenced = false;
  lines.forEach((l, i) => {
    if (/^\s*```/.test(l)) fenced = !fenced;
    else if (!fenced && /^## Entry #\d+ — /.test(l)) starts.push(i);
  });
  return starts.map((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    const head = /^## Entry #(\d+) — (.+?)\s*$/.exec(lines[start]);
    let body = lines.slice(start + 1, end).join("\n").replace(/\n-{3,}\s*$/g, "").trim();
    const metaMatch = /^\*\*Slice\(s\):\*\*\s*(.*?)\s*\|\s*\*\*Wave:\*\*\s*(.*?)\s*\|\s*\*\*Status:\*\*\s*(.*)$/m.exec(body);
    const rawTitle = head[2];
    const issue = /\(#(\d+)\)\s*$/.exec(rawTitle)?.[1] ?? null;
    const title = rawTitle.replace(/\s*\(#\d+\)\s*$/, "").replace(/^S\d+:\s*/, "");
    const sliceText = metaMatch?.[1] ?? "";
    if (metaMatch) body = body.replace(metaMatch[0], "").trim();
    const sections = [];
    let current = null;
    let inFence = false;
    for (const line of body.split("\n")) {
      if (/^\s*```/.test(line)) inFence = !inFence;
      const h = !inFence && /^### (.+)$/.exec(line);
      if (h) {
        current = { heading: h[1].trim(), lines: [] };
        sections.push(current);
      } else if (current) current.lines.push(line);
    }
    for (const sec of sections) {
      sec.markdown = sec.lines.join("\n").trim();
      delete sec.lines;
    }
    return {
      number: Number(head[1]),
      title,
      issue,
      slices: [...sliceText.matchAll(/`(S\d+)`/g)].map((m) => m[1]),
      sliceLabel: sliceText.replace(/`/g, ""),
      wave: metaMatch?.[2]?.trim() ?? "",
      status: metaMatch?.[3]?.trim() ?? "",
      markdown: body,
      sections,
    };
  });
}

/** First bullet (or paragraph) of "What Was Built", flattened to plain text, for index cards. */
export function summarise(entry, max = 230) {
  const sec = entry.sections.find((s) => /what was built/i.test(s.heading)) ?? entry.sections[0];
  if (!sec) return "";
  const first = sec.markdown.split(/\n(?=[-*] |\d+\. )/)[0].replace(/^[-*]\s+|^\d+\.\s+/, "");
  const text = stripHtml(renderInline(first.replace(/\n\s*/g, " ")), "");
  return text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : text;
}

export const statusBucket = (status) => (/^resolved/i.test(status) ? "resolved" : /^mitigated/i.test(status) ? "mitigated" : "open");

const cellHtml = (c) => renderInline(c.text);

/** Reads the severity rubric, risks table and bug table from the register's markdown. */
export function parseRegisters(markdown) {
  const tokens = new Marked({ gfm: true }).lexer(markdown);
  const tables = tokens.filter((t) => t.type === "table");
  const rowsOf = (t) => t.rows.map((r) => Object.fromEntries(t.header.map((h, i) => [h.text, r[i]])));
  const byHeader = (first) => tables.find((t) => t.header[0].text === first);
  const rubric = byHeader("Level");
  const risks = byHeader("ID");
  const bugs = byHeader("Bug ID");
  const plain = (c) => stripHtml(cellHtml(c));
  return {
    rubric: rubric ? rowsOf(rubric).map((r) => ({ level: plain(r.Level), definition: cellHtml(r.Definition), action: cellHtml(r["Target Action"]) })) : [],
    risks: risks
      ? rowsOf(risks).map((r) => ({
          id: plain(r.ID),
          area: plain(r.Area),
          risk: cellHtml(r["Risk / Pitfall"]),
          mitigation: cellHtml(r["Mitigation Strategy"]),
          status: plain(r.Status),
          bucket: statusBucket(plain(r.Status)),
        }))
      : [],
    bugs: bugs
      ? rowsOf(bugs).map((r) => ({
          id: plain(r["Bug ID"]),
          issue: plain(r["GitHub Issue"]),
          severity: plain(r.Severity),
          area: plain(r.Area),
          summary: cellHtml(r.Summary),
          cause: cellHtml(r["Root Cause"]),
          fix: cellHtml(r["Mitigation / Fix"]),
          status: plain(r.Status),
          bucket: statusBucket(plain(r.Status)),
        }))
      : [],
  };
}

/** Which waves are complete: every slice in the wave has a Completed devlog entry. */
export function waveProgress(entries, slicesJson) {
  const done = new Set(entries.filter((e) => /^completed/i.test(e.status)).flatMap((e) => e.slices));
  return slicesJson.milestones.map((m) => {
    const ids = slicesJson.slices.filter((s) => s.milestone === m.title).map((s) => s.id);
    const finished = ids.filter((id) => done.has(id));
    return { title: m.title, total: ids.length, done: finished.length, complete: ids.length > 0 && finished.length === ids.length };
  });
}

const pill = (text, cls = "") => `<span class="pill ${cls}">${escapeHtml(text)}</span>`;
const shortWave = (w) => w.replace(/\s+[—-]\s+.*$/, "");

function entryPills(e, latest) {
  const out = [];
  if (latest) out.push(pill("Latest", "pill-accent"));
  if (e.slices.length) out.push(...e.slices.map((s) => pill(s)));
  else if (e.sliceLabel) out.push(pill(e.sliceLabel.replace(/\s*\(.*\)$/, "")));
  if (e.wave) out.push(pill(shortWave(e.wave)));
  return out.join(" ");
}

function whereItIsNow({ entries, waves, bugs, quality }) {
  const latest = entries[entries.length - 1];
  const doneWaves = waves.filter((w) => w.complete).length;
  const slicesDone = waves.reduce((n, w) => n + w.done, 0);
  const slicesTotal = waves.reduce((n, w) => n + w.total, 0);
  const open = bugs.filter((b) => b.bucket === "open").length;
  const rows = [
    ["Latest", `<a href="${entryPath(latest.number)}">Entry ${latest.number}</a>: ${escapeHtml(latest.slices.join(", ") || latest.title)}`],
    ["Slices", `${slicesDone} of ${slicesTotal} shipped`],
    ["Waves", `${doneWaves} of ${waves.length} complete`],
    ["Tests", quality ? `${quality.passed} passing in ${quality.files} files` : "n/a"],
    ["Bugs", `${bugs.length} logged, ${open} open`],
  ];
  return `<aside class="now-card" aria-labelledby="now-title"><h2 id="now-title">Where it is now</h2><dl>${rows
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
    .join("")}</dl>${quality ? `<p class="muted small">Test counts as of ${escapeHtml(quality.generatedAt)}.</p>` : ""}</aside>`;
}

function rail(entries, currentNumber) {
  const latest = entries[entries.length - 1].number;
  const items = [...entries]
    .reverse()
    .map((e) => {
      const here = e.number === currentNumber;
      return `<li><a href="${entryPath(e.number)}"${here ? ' aria-current="page"' : ""}><span class="rail-n">Entry ${e.number}${e.number === latest ? ' <span class="pill pill-accent">Latest</span>' : ""}</span><span class="rail-t">${escapeHtml(e.title)}</span></a></li>`;
    })
    .join("");
  return `<nav class="rail" aria-label="Devlog entries"><h2 class="rail-title">Entries</h2><ol>${items}</ol></nav>`;
}

/**
 * @param {{ root?: string, devlogMarkdown: string, registerMarkdown: string, slicesJson: object, quality: object|null, linkRegistry?: object }} ctx
 */
export function buildDevlogPages({ devlogMarkdown, registerMarkdown, slicesJson, quality, linkRegistry = {} }) {
  const entries = parseDevlog(devlogMarkdown);
  const registers = parseRegisters(registerMarkdown);
  const waves = waveProgress(entries, slicesJson);
  const resolveLink = makeLinkResolver(linkRegistry);
  const resolveImage = (s) => s.replace(/^(\.\/)?screenshots\//, "/assets/screenshots/");
  const latest = entries[entries.length - 1];
  const pages = [];

  // One page per entry.
  entries.forEach((e, i) => {
    const demoted = e.markdown.replace(/^### /gm, "## ");
    const { html, headings } = renderMarkdown(demoted, { resolveLink, resolveImage });
    const prev = entries[i - 1];
    const next = entries[i + 1];
    const nav = `<nav class="post-nav" aria-label="Entry navigation">${
      prev ? `<a class="card" rel="prev" href="${entryPath(prev.number)}"><span class="muted small">Previous</span><strong>Entry ${prev.number}: ${escapeHtml(prev.title)}</strong></a>` : "<span></span>"
    }${next ? `<a class="card" rel="next" href="${entryPath(next.number)}"><span class="muted small">Next</span><strong>Entry ${next.number}: ${escapeHtml(next.title)}</strong></a>` : "<span></span>"}</nav>`;
    pages.push({
      path: entryPath(e.number),
      title: `Entry ${e.number}: ${e.title}`,
      description: summarise(e, 160),
      nav: undefined,
      navGroup: "/devlog/",
      body: `<div class="wrap page devlog-layout">
${rail(entries, e.number)}
<article class="post">
<header class="post-head"><p class="eyebrow">Devlog · Entry ${pad(e.number)}</p><h1>${escapeHtml(e.title)}</h1>
<div class="pills">${entryPills(e, e.number === latest.number)}${e.status ? " " + pill(e.status.replace(/\s*\(.*\)$/, ""), /^completed/i.test(e.status) ? "pill-ok" : "pill-warn") : ""}</div></header>
<div class="prose">${html}</div>
${nav}
</article>
</div>`,
      text: stripHtml(html),
      headings: headings.map((h) => h.text),
    });
  });

  // Index.
  const cards = [...entries]
    .reverse()
    .map(
      (e) => `<li class="entry-card"><a href="${entryPath(e.number)}"><span class="entry-n">Entry ${e.number}</span><span class="entry-title">${escapeHtml(e.title)}</span><span class="pills">${entryPills(e, e.number === latest.number)}</span><span class="entry-sum">${escapeHtml(summarise(e))}</span></a></li>`,
    )
    .join("");
  pages.push({
    path: "/devlog/",
    title: "Devlog",
    description: "Every slice of Superboard as it was built: what shipped, what broke, and why decisions went the way they did.",
    nav: { order: 10 },
    body: `<div class="wrap page devlog-index">
<div class="index-main"><p class="eyebrow">Engineering journal</p><h1>Devlog</h1>
<p class="lead">One entry per slice, written as it shipped, newest first. Generated straight from <code>docs/DEVLOG.md</code>.</p>
<ol class="entry-list">${cards}</ol></div>
${whereItIsNow({ entries, waves, bugs: registers.bugs, quality })}
</div>`,
    text: `Devlog ${entries.map((e) => e.title).join(" ")}`,
    headings: [],
  });

  // Bugs & Mitigations.
  pages.push(buildBugsPage(registers, linkRegistry));

  const searchExtra = [
    ...registers.bugs.map((b) => ({ title: `${b.id}: ${stripHtml(b.summary).slice(0, 90)}`, url: `/bugs/#${b.id.toLowerCase()}`, text: stripHtml(`${b.summary} ${b.cause} ${b.fix} ${b.area} ${b.severity}`), headings: [b.area] })),
    ...registers.risks.map((r) => ({ title: `${r.id}: ${r.area}`, url: `/bugs/#${r.id.toLowerCase()}`, text: stripHtml(`${r.risk} ${r.mitigation}`), headings: [r.area] })),
  ];
  const bugsPage = pages.find((p) => p.path === "/bugs/");
  bugsPage.searchEntries = searchExtra;

  return { pages, entries, registers, waves };
}

const SEVERITIES = ["P0", "P1", "P2", "P3"];
const BUCKETS = ["resolved", "mitigated", "open"];

function filterControls() {
  const group = (legend, name, values) =>
    `<fieldset><legend>${legend}</legend>${values
      .map((v) => `<label class="chip"><input type="checkbox" name="${name}" value="${v}" checked> ${v[0].toUpperCase() + v.slice(1)}</label>`)
      .join("")}</fieldset>`;
  return `<form class="filters" data-filter-root hidden aria-label="Filter the bug log">${group("Severity", "severity", SEVERITIES)}${group("Status", "status", BUCKETS)}<p class="muted small" role="status" aria-live="polite" data-filter-count></p></form>`;
}

function buildBugsPage({ rubric, risks, bugs }, linkRegistry) {
  const count = (f) => bugs.filter(f).length;
  const stats = [
    ["Bugs logged", bugs.length],
    ["Resolved", count((b) => b.bucket === "resolved")],
    ["Still open", count((b) => b.bucket === "open")],
    ["P0 / P1", count((b) => /^P[01]/.test(b.severity))],
    ["Risks tracked", risks.length],
  ]
    .map(([k, v]) => `<li class="stat"><strong>${v}</strong><span>${k}</span></li>`)
    .join("");

  const sev = (s) => s.match(/^P\d/)?.[0] ?? s;
  const bugRows = bugs
    .map(
      (b) => `<tr id="${b.id.toLowerCase()}" data-severity="${escapeHtml(sev(b.severity))}" data-status="${b.bucket}">
<th scope="row">${escapeHtml(b.id)}<br><span class="muted small">${escapeHtml(b.issue)}</span></th>
<td>${pill(sev(b.severity), "sev-" + sev(b.severity).toLowerCase())}</td>
<td>${escapeHtml(b.area)}</td>
<td><div>${b.summary}</div><details><summary>Root cause and fix</summary><p><strong>Root cause.</strong> ${b.cause}</p><p><strong>Fix.</strong> ${b.fix}</p></details></td>
<td>${pill(b.status.replace(/\s*\(.*$/, ""), "status-" + b.bucket)}${/\(/.test(b.status) ? `<br><span class="muted small">${escapeHtml(b.status.replace(/^[^(]*/, ""))}</span>` : ""}</td></tr>`,
    )
    .join("\n");

  const riskRows = risks
    .map(
      (r) => `<tr id="${r.id.toLowerCase()}"><th scope="row">${escapeHtml(r.id)}</th><td>${escapeHtml(r.area)}</td><td>${r.risk}</td><td>${r.mitigation}</td><td>${pill(r.status.replace(/\s*\(.*$/, ""), "status-" + r.bucket)}${/\(/.test(r.status) ? `<br><span class="muted small">${escapeHtml(r.status.replace(/^[^(]*/, ""))}</span>` : ""}</td></tr>`,
    )
    .join("\n");

  const rubricRows = rubric.map((r) => `<tr><th scope="row">${escapeHtml(r.level)}</th><td>${r.definition}</td><td>${r.action}</td></tr>`).join("");
  const wrap = (label, inner) => `<div class="table-wrap" tabindex="0" role="region" aria-label="${label}">${inner}</div>`;

  return {
    path: "/bugs/",
    title: "Bugs & Mitigations",
    description: "Every bug found while building Superboard, its root cause and fix, plus the risks designed out before they bit.",
    nav: { order: 50, title: "Bugs" },
    body: `<div class="wrap page">
<p class="eyebrow">Honest accounting</p><h1>Bugs &amp; Mitigations</h1>
<p class="lead">What went wrong, why, and what stops it happening again. Generated from <code>docs/BUGS_AND_MITIGATIONS.md</code>; statuses are quoted as written, including the ones still waiting on a real-browser check.</p>
<ul class="stats">${stats}</ul>
<h2 id="bug-log">Bug log</h2>
${filterControls()}
${wrap("Bug log", `<table class="register" data-filter-table><thead><tr><th scope="col">Bug</th><th scope="col">Severity</th><th scope="col">Area</th><th scope="col">What happened</th><th scope="col">Status</th></tr></thead><tbody>
${bugRows}
</tbody></table>`)}
<h2 id="risks">Proactive risks</h2>
<p>Pitfalls known in advance for this stack, and how each is mitigated.</p>
${wrap("Proactive risks", `<table class="register"><thead><tr><th scope="col">Risk</th><th scope="col">Area</th><th scope="col">Pitfall</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead><tbody>
${riskRows}
</tbody></table>`)}
<h2 id="severity">Severity rubric</h2>
${wrap("Severity rubric", `<table><thead><tr><th scope="col">Level</th><th scope="col">Definition</th><th scope="col">Target action</th></tr></thead><tbody>${rubricRows}</tbody></table>`)}
</div>`,
    text: "Bugs and mitigations register",
    headings: ["Bug log", "Proactive risks", "Severity rubric"],
  };
}
