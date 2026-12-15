// The delivery plan: waves > epics > slices, joined with the GitHub issues and project board.
// The board lives on GitHub, so `pnpm site:snapshot` records it into site/data/plan.json (committed);
// the site build only reads that file.
import { escapeHtml, stripHtml } from "./markdown.mjs";
import { entryPath, pad } from "./devlog.mjs";

export const BOARD_FALLBACK = { title: "Superboard delivery", number: 17, url: "https://github.com/users/decagondev/projects/17" };

/** Turns `gh project item-list` JSON into the compact snapshot the site reads. */
export function buildPlanSnapshot(itemList, { generatedAt, board = BOARD_FALLBACK }) {
  const items = [];
  for (const it of itemList.items ?? []) {
    const labels = it.labels ?? [];
    const sliceId = /^\[(S\d+)\]/.exec(it.title)?.[1];
    const epicId = /^\[EPIC (E\d+)\]/.exec(it.title)?.[1];
    const id = sliceId ?? epicId;
    if (!id) continue; // not a plan item
    const label = (prefix) => labels.find((l) => l.startsWith(prefix))?.slice(prefix.length) ?? null;
    items.push({
      id,
      kind: epicId ? "epic" : "slice",
      number: it.content?.number ?? null,
      title: it.title.replace(/^\[[^\]]+\]\s*/, ""),
      status: it.status ?? "Todo",
      url: it.content?.url ?? null,
      size: label("size:"),
      priority: label("priority:"),
    });
  }
  items.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id, "en", { numeric: true }) : a.kind === "epic" ? -1 : 1));
  return { generatedAt, board, items };
}

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const waveNumber = (title) => /Wave (\d+)/.exec(title)?.[1];
export const wavePath = (title) => `/plan/wave-${waveNumber(title)}/`;
const waveName = (title) => title.replace(/^Wave \d+\s*[—-]\s*/, "");

const STATUS_CLASS = { Done: "status-resolved", "In Progress": "status-open", Todo: "" };
const statusPill = (s) => `<span class="pill ${STATUS_CLASS[s] ?? ""}">${escapeHtml(s)}</span>`;

function progressBar(done, total, label) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div class="progress" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><span style="width:${pct}%"></span></div>`;
}
export { progressBar };

/** Joins slices.json (the plan) with plan.json (board state) and the devlog entries (what shipped). */
export function joinPlan({ slicesJson, plan, entries }) {
  const boardById = new Map((plan?.items ?? []).map((i) => [i.id, i]));
  const entryBySlice = new Map();
  for (const e of entries) for (const s of e.slices) entryBySlice.set(s, e);
  const shipped = (id) => /^completed/i.test(entryBySlice.get(id)?.status ?? "");
  return slicesJson.milestones.map((m) => {
    const epics = slicesJson.epics
      .filter((e) => e.wave === m.title)
      .map((epic) => {
        const slices = epic.slices.map((id) => {
          const def = slicesJson.slices.find((s) => s.id === id);
          const board = boardById.get(id);
          const entry = entryBySlice.get(id);
          return {
            id,
            title: def.title.replace(/^\[[^\]]+\]\s*/, ""),
            userStory: def.user_story,
            criteria: def.acceptance_criteria ?? [],
            size: def.size_label?.replace("size:", "") ?? null,
            priority: def.priority_label?.replace("priority:", "") ?? null,
            issue: board?.number ?? null,
            url: board?.url ?? null,
            status: shipped(id) ? "Done" : (board?.status ?? "Todo"),
            boardStatus: board?.status ?? null,
            entry: entry?.number ?? null,
          };
        });
        const b = boardById.get(epic.id);
        return { id: epic.id, title: epic.title.replace(/^\[[^\]]+\]\s*/, ""), goal: epic.goal, issue: b?.number ?? null, url: b?.url ?? null, slices, done: slices.filter((s) => s.status === "Done").length };
      });
    const all = epics.flatMap((e) => e.slices);
    return {
      title: m.title,
      name: waveName(m.title),
      number: Number(waveNumber(m.title)),
      description: m.description,
      epics,
      total: all.length,
      done: all.filter((s) => s.status === "Done").length,
    };
  });
}

const issueLink = (issue, url, linkIssues) =>
  issue == null ? "" : linkIssues && url ? `<a href="${escapeHtml(url)}" rel="noopener noreferrer">#${issue}</a>` : `<span>#${issue}</span>`;

function sliceRow(s, { linkIssues, shots }) {
  const entry = s.entry ? ` · <a href="${entryPath(s.entry)}">Devlog entry ${s.entry}</a>` : "";
  const crit = s.criteria.length ? `<ul>${s.criteria.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : "";
  const sh = (shots ?? []).filter((x) => x.slice === s.id);
  const thumbs = sh.length ? `<p class="slice-shots">${sh.map((x) => `<a href="/gallery/#${x.id}">${escapeHtml(x.title)}</a>`).join(" · ")}</p>` : "";
  return `<li class="slice" id="${s.id.toLowerCase()}"><details><summary><span class="slice-id">${s.id}</span><span class="slice-title">${escapeHtml(s.title)}</span>${statusPill(s.status)}</summary>
<div class="slice-body"><p>${escapeHtml(s.userStory ?? "")}</p>${crit}<p class="muted small">${[s.size && `Size ${s.size}`, s.priority && `Priority ${s.priority}`, issueLink(s.issue, s.url, linkIssues)].filter(Boolean).join(" · ")}${entry}</p>${thumbs}</div></details></li>`;
}

export function buildPlanPages({ slicesJson, plan, entries, shots = [], linkIssues = true, linkBoard = false }) {
  const waves = joinPlan({ slicesJson, plan, entries });
  const board = plan?.board ?? BOARD_FALLBACK;
  const snap = plan ? `Board snapshot taken ${escapeHtml(plan.generatedAt)}.` : "No board snapshot recorded.";
  const pages = [];

  const overview = waves
    .map(
      (w) => `<li class="card wave-card"><h2><a href="${wavePath(w.title)}">Wave ${w.number}: ${escapeHtml(w.name)}</a></h2><p>${escapeHtml(w.description)}</p>${progressBar(w.done, w.total, `Wave ${w.number} progress`)}<p class="muted small">${w.done} of ${w.total} slices shipped · ${w.epics.length} epic${w.epics.length === 1 ? "" : "s"}</p></li>`,
    )
    .join("");
  pages.push({
    path: "/plan/",
    title: "Plan",
    description: "The whole delivery plan: waves, epics and vertical slices, with what has shipped.",
    nav: { order: 20 },
    body: `<div class="wrap page"><p class="eyebrow">How the work was organised</p><h1>Plan</h1>
<p class="lead">${NUMBER_WORDS[waves.length] ?? waves.length} waves, ${waves.reduce((n, w) => n + w.epics.length, 0)} epics and ${waves.reduce((n, w) => n + w.total, 0)} vertical slices, each one a thin, shippable cut through the stack. Work was tracked on a ${linkBoard ? `<a href="${escapeHtml(board.url)}" rel="noopener noreferrer">GitHub Projects board</a>` : "GitHub Projects board"} and every slice went through the same loop: ticket, branch, tests, devlog, review, merge.</p>
<ul class="grid wave-grid">${overview}</ul><p class="muted small">${snap} "Shipped" means the slice has a Completed devlog entry.</p></div>`,
    text: "Plan waves epics slices " + waves.map((w) => w.name).join(" "),
    headings: waves.map((w) => `Wave ${w.number}: ${w.name}`),
  });

  for (const w of waves) {
    const epics = w.epics
      .map(
        (e) => `<section class="epic" aria-labelledby="${e.id.toLowerCase()}-h"><h2 id="${e.id.toLowerCase()}-h">${e.id}: ${escapeHtml(e.title)}</h2><p class="muted">${escapeHtml(e.goal)} ${issueLink(e.issue, e.url, linkIssues)}</p>${progressBar(e.done, e.slices.length, `${e.id} progress`)}<ul class="slice-list">${e.slices.map((s) => sliceRow(s, { linkIssues, shots })).join("")}</ul></section>`,
      )
      .join("");
    const prev = waves.find((x) => x.number === w.number - 1);
    const next = waves.find((x) => x.number === w.number + 1);
    pages.push({
      path: wavePath(w.title),
      title: `Wave ${w.number}: ${w.name}`,
      description: w.description,
      body: `<div class="wrap page"><p class="eyebrow"><a href="/plan/">Plan</a> · Wave ${w.number}</p><h1>${escapeHtml(w.name)}</h1><p class="lead">${escapeHtml(w.description)}</p>
${progressBar(w.done, w.total, `Wave ${w.number} progress`)}<p class="muted small">${w.done} of ${w.total} slices shipped. ${snap}</p>
${epics}
<nav class="post-nav" aria-label="Wave navigation">${prev ? `<a class="card" rel="prev" href="${wavePath(prev.title)}"><span class="muted small">Previous</span><strong>Wave ${prev.number}: ${escapeHtml(prev.name)}</strong></a>` : "<span></span>"}${next ? `<a class="card" rel="next" href="${wavePath(next.title)}"><span class="muted small">Next</span><strong>Wave ${next.number}: ${escapeHtml(next.name)}</strong></a>` : "<span></span>"}</nav></div>`,
      text: stripHtml(w.epics.map((e) => `${e.title} ${e.goal} ` + e.slices.map((s) => `${s.id} ${s.title} ${s.userStory} ${s.criteria.join(" ")}`).join(" ")).join(" ")),
      headings: w.epics.map((e) => `${e.id}: ${e.title}`),
      searchEntries: w.epics.flatMap((e) => e.slices.map((s) => ({ title: `${s.id}: ${s.title}`, url: `${wavePath(w.title)}#${s.id.toLowerCase()}`, text: `${s.userStory} ${s.criteria.join(" ")}`, headings: [e.title] }))),
    });
  }
  return { pages, waves };
}

export { pad };
