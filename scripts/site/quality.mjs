// Quality page: test counts by area, the eval gate, smoke scripts and the accessibility story.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { escapeHtml } from "./markdown.mjs";
import { progressBar } from "./plan.mjs";

/** Which part of the system a test file covers. Order matters: first match wins. */
export const AREAS = [
  ["Accessibility (axe)", (f) => /a11y/.test(f)],
  ["Real-time sync", (f) => /(^|\/)realtime(\/|\.)/.test(f) || /\/realtime\//.test(f)],
  ["API and data (Worker)", (f) => f.startsWith("src/worker/")],
  ["Client UI", (f) => f.startsWith("src/client/")],
  ["Shared logic", (f) => f.startsWith("src/shared/")],
  ["Screenshot and docs tooling", (f) => f.startsWith("scripts/screenshots/") || f.startsWith("scripts/docs/")],
  ["Project site", (f) => f.startsWith("scripts/site/")],
];
export const areaOf = (file) => AREAS.find(([, test]) => test(file))?.[0] ?? "Other";

/** `files`: [{ file (repo-relative, forward slashes), tests }] -> per-area totals, in AREAS order. */
export function summariseByArea(files) {
  const totals = new Map();
  for (const f of files) {
    const a = areaOf(f.file);
    const cur = totals.get(a) ?? { name: a, files: 0, tests: 0 };
    cur.files += 1;
    cur.tests += f.tests;
    totals.set(a, cur);
  }
  const order = [...AREAS.map(([n]) => n), "Other"];
  return order.filter((n) => totals.has(n)).map((n) => totals.get(n));
}

export function gateSteps(gateSource) {
  return [...gateSource.matchAll(/^\s*runStep\(\s*"([^"]+)"/gm)].map((m) => m[1]);
}

export function smokeScripts(root) {
  const dir = resolve(root, "scripts/smoke");
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).scripts;
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => {
      const src = readFileSync(resolve(dir, f), "utf8");
      const doc = /\/\*\*([\s\S]*?)\*\//.exec(src)?.[1] ?? "";
      const summary = doc.split("\n").map((l) => l.replace(/^\s*\*\s?/, "").trim()).find(Boolean) ?? "";
      const script = Object.keys(pkg).find((k) => pkg[k].includes(`scripts/smoke/${f}`));
      return { file: f, script, summary: summary.replace(/:$/, "") };
    });
}

export function buildQualityPage({ root, quality, bugs }) {
  const gate = gateSteps(readFileSync(resolve(root, "scripts/eval/gate.mjs"), "utf8"));
  const smoke = smokeScripts(root);
  const areas = quality?.areas ?? [];
  const max = Math.max(1, ...areas.map((a) => a.tests));
  const resolved = bugs.filter((b) => b.bucket !== "open").length;
  const stats = [
    [quality?.passed ?? "n/a", "tests passing"],
    [quality?.files ?? "n/a", "test files"],
    [areas.find((a) => /Accessibility/.test(a.name))?.tests ?? 0, "axe accessibility tests"],
    [`${resolved}/${bugs.length}`, "bugs fixed or mitigated"],
  ]
    .map(([v, k]) => `<li class="stat"><strong>${v}</strong><span>${k}</span></li>`)
    .join("");
  const areaRows = areas
    .map((a) => `<tr><th scope="row">${escapeHtml(a.name)}</th><td>${a.files}</td><td>${a.tests}</td><td class="bar-cell">${progressBar(a.tests, max, `${a.name}: ${a.tests} tests`)}</td></tr>`)
    .join("");
  return {
    path: "/quality/",
    title: "Quality",
    description: "How Superboard is tested: counts by area, the eval gate every slice must pass, and the end-to-end smoke scripts.",
    nav: { order: 30 },
    body: `<div class="wrap page"><p class="eyebrow">Evidence, not assertions</p><h1>Quality</h1>
<p class="lead">Every slice ships with tests and must pass one command before it can merge. Counts below are a recorded snapshot${quality ? ` (${escapeHtml(quality.generatedAt)})` : ""}, refreshed with <code>pnpm site:snapshot</code>.</p>
<ul class="stats">${stats}</ul>
<h2 id="by-area">Tests by area</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Tests by area"><table><thead><tr><th scope="col">Area</th><th scope="col">Files</th><th scope="col">Tests</th><th scope="col"><span class="visually-hidden">Share</span></th></tr></thead><tbody>${areaRows}</tbody></table></div>
<h2 id="eval-gate">The eval gate</h2>
<p>One command, <code>pnpm eval:gate</code>, runs these steps in order and stops at the first failure. CI runs the same checks on every pull request.</p>
<ol class="steps">${gate.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}</ol>
<h2 id="smoke">Smoke scripts</h2>
<p>Unit and integration tests use in-memory fakes. These scripts run against a real local Worker (workerd) to check what fakes cannot: the real Durable Object, WebSockets and R2.</p>
<ul class="grid">${smoke.map((s) => `<li class="card"><h3><code>${escapeHtml(s.script ? "pnpm " + s.script : s.file)}</code></h3><p>${escapeHtml(s.summary)}</p></li>`).join("")}</ul>
<h2 id="a11y">Accessibility</h2>
<p>Components and the generated site are checked with axe-core in tests, and the site is audited in real Chrome (including colour contrast, in both themes, at desktop and phone width) with <code>pnpm site:audit</code>. A real-browser accessibility pass over the app itself is still outstanding; see the <a href="/engineering/known-gaps/">known gaps</a> and the <a href="/engineering/testing/">testing strategy</a>.</p></div>`,
    text: "Quality tests eval gate smoke accessibility " + gate.join(" "),
    headings: ["Tests by area", "The eval gate", "Smoke scripts", "Accessibility"],
  };
}
