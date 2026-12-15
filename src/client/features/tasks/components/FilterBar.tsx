import { Search, X } from "lucide-react";
import { LabelPill } from "@/features/labels/components/LabelPill";
import type { LabelItem } from "@/features/labels/hooks/useLabels";
import { TASK_PRIORITIES, type TaskPriority } from "@shared/validators/board";
import { countActiveFilters, hasActiveFilters, type TaskFilters } from "../lib/filter";
import { PRIORITY_STYLES } from "./TaskDrawer";

type Props = {
  filters: TaskFilters;
  onChange: (patch: Partial<TaskFilters>, options?: { replace?: boolean }) => void;
  onClear: () => void;
  members: Array<{ userId: string; name: string }>;
  labels: LabelItem[];
  visibleCount: number;
  totalCount: number;
};

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function FilterBar({ filters, onChange, onClear, members, labels, visibleCount, totalCount }: Props) {
  const active = hasActiveFilters(filters);

  return (
    <div
      role="search"
      aria-label="Filter cards"
      data-testid="filter-bar"
      className="mb-4 space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value }, { replace: true })}
            placeholder="Search cards…"
            aria-label="Search cards"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
          />
        </div>

        <select
          value={filters.assignee ?? ""}
          onChange={(e) => onChange({ assignee: e.target.value || null })}
          aria-label="Filter by assignee"
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
        >
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1" role="group" aria-label="Filter by priority">
          {TASK_PRIORITIES.map((p: TaskPriority) => {
            const on = filters.priorities.includes(p);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ priorities: toggle(filters.priorities, p) })}
                className={`rounded px-2 py-1 text-[11px] font-medium capitalize ${PRIORITY_STYLES[p]} ${
                  on ? "ring-2 ring-white/70" : "opacity-60 hover:opacity-100"
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>

        {active && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
            Clear all
          </button>
        )}
      </div>

      {labels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by label">
          <span className="text-[11px] text-slate-500">Labels</span>
          {labels.map((l) => {
            const on = filters.labels.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                aria-label={`Filter label ${l.name}`}
                onClick={() => onChange({ labels: toggle(filters.labels, l.id) })}
                className={`rounded-full ${on ? "ring-2 ring-white/70" : "opacity-60 hover:opacity-100"}`}
              >
                <LabelPill label={l} compact />
              </button>
            );
          })}
        </div>
      )}

      {active && (
        <p className="text-[11px] text-slate-400" aria-live="polite" data-testid="filter-summary">
          Showing {visibleCount} of {totalCount} cards · {countActiveFilters(filters)} filter
          {countActiveFilters(filters) === 1 ? "" : "s"} active
        </p>
      )}
    </div>
  );
}
