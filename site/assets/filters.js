// Progressive enhancement for the bug log: the filter form is hidden until this runs, so without
// JavaScript every row is simply visible. Pure `visible()` is exported for tests.

export function visible(row, selected) {
  return selected.severity.has(row.dataset.severity) && selected.status.has(row.dataset.status);
}

export function applyFilters(form, table) {
  const selected = { severity: new Set(), status: new Set() };
  for (const box of form.querySelectorAll("input[type=checkbox]:checked")) selected[box.name].add(box.value);
  const rows = [...table.querySelectorAll("tbody tr")];
  let shown = 0;
  for (const row of rows) {
    const show = visible(row, selected);
    row.hidden = !show;
    if (show) shown++;
  }
  const out = form.querySelector("[data-filter-count]");
  if (out) out.textContent = `Showing ${shown} of ${rows.length}`;
  return shown;
}

export function initFilters(root = document) {
  const form = root.querySelector("[data-filter-root]");
  const table = root.querySelector("[data-filter-table]");
  if (!form || !table) return;
  form.hidden = false;
  form.addEventListener("change", () => applyFilters(form, table));
  applyFilters(form, table);
  // A deep link to a hidden row (e.g. /bugs/#bug-017) should still land on it.
  const open = () => {
    const row = location.hash && root.getElementById?.(location.hash.slice(1));
    if (row && row.hidden) {
      for (const box of form.querySelectorAll("input")) box.checked = true;
      applyFilters(form, table);
      row.scrollIntoView();
    }
  };
  window.addEventListener("hashchange", open);
  open();
}
