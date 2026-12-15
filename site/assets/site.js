import { search } from "./search.js";

const root = document.documentElement;
const toggle = document.getElementById("theme-toggle");
const icon = document.getElementById("theme-icon");

function paintToggle() {
  const light = root.dataset.theme === "light";
  toggle.setAttribute("aria-pressed", String(light));
  toggle.setAttribute("aria-label", light ? "Dark theme" : "Light theme");
  icon.textContent = light ? "☾" : "☀";
}
toggle.addEventListener("click", () => {
  const next = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = next;
  try {
    localStorage.setItem("superboard_site_theme", next);
  } catch {}
  paintToggle();
});
paintToggle();

// Search
const dialog = document.getElementById("search-dialog");
const input = document.getElementById("search-input");
const results = document.getElementById("search-results");
const status = document.getElementById("search-status");
const opener = document.getElementById("search-open");
let index = null;
let active = -1;

async function load() {
  if (index) return index;
  status.textContent = "Loading…";
  try {
    index = await (await fetch("/search-index.json")).json();
  } catch {
    index = [];
    status.textContent = "Search is unavailable right now.";
  }
  return index;
}

function render() {
  const q = input.value;
  const hits = index ? search(index, q) : [];
  results.replaceChildren();
  active = -1;
  if (!q.trim()) status.textContent = "Type to search every page.";
  else status.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? "" : "s"}` : "No results.";
  for (const h of hits) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = h.entry.url;
    const t = document.createElement("strong");
    t.textContent = h.entry.title;
    const s = document.createElement("span");
    s.textContent = h.snippet;
    a.append(t, s);
    li.append(a);
    results.append(li);
  }
}

async function open() {
  if (!dialog.open) dialog.showModal();
  await load();
  if (!dialog.open) return; // closed again while the index was loading
  input.focus();
  input.select();
  render();
}
opener.addEventListener("click", open);
input.addEventListener("input", render);
input.addEventListener("keydown", (e) => {
  // A search field swallows Escape to clear itself; here Escape should simply close the dialog.
  if (e.key === "Escape") {
    e.preventDefault();
    dialog.close();
    return;
  }
  const links = [...results.querySelectorAll("a")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!links.length) return;
    active = (active + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
    links[active].focus();
  }
});
results.addEventListener("keydown", (e) => {
  const links = [...results.querySelectorAll("a")];
  const i = links.indexOf(document.activeElement);
  if (e.key === "ArrowDown") {
    e.preventDefault();
    links[Math.min(i + 1, links.length - 1)].focus();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    (i <= 0 ? input : links[i - 1]).focus();
  }
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});
document.addEventListener("keydown", (e) => {
  const typing = /^(input|textarea|select)$/i.test(document.activeElement?.tagName ?? "");
  if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
    e.preventDefault();
    open();
  }
});

if (document.querySelector("[data-filter-root]")) import("./filters.js").then((m) => m.initFilters());
