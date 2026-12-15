import { TASK_PRIORITIES, type TaskPriority } from "@shared/validators/board";
import type { TaskItem } from "../hooks/useTasks";

export type TaskFilters = {
  /** Free text; every whitespace-separated term must appear in the title, description or a subtask title. */
  q: string;
  /** null = everyone, "unassigned", "me", or a user id. */
  assignee: string | null;
  /** A task matches if it has ANY of these labels. */
  labels: string[];
  /** A task matches if its priority is ANY of these. */
  priorities: TaskPriority[];
};

export const EMPTY_FILTERS: TaskFilters = { q: "", assignee: null, labels: [], priorities: [] };

export const FILTER_PARAM_KEYS = ["q", "assignee", "labels", "priority"] as const;

const list = (value: string | null) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

/** Parses `location.search`; unknown priorities are dropped, duplicates removed. */
export function parseFilters(search: string): TaskFilters {
  const params = new URLSearchParams(search);
  const priorities = [...new Set(list(params.get("priority")))].filter((p): p is TaskPriority =>
    (TASK_PRIORITIES as readonly string[]).includes(p)
  );
  return {
    q: params.get("q") ?? "",
    assignee: params.get("assignee")?.trim() || null,
    labels: [...new Set(list(params.get("labels")))],
    priorities,
  };
}

/** Inverse of `parseFilters`: empty values become `null` so the param is removed from the URL. */
export function filtersToParams(f: TaskFilters): Record<(typeof FILTER_PARAM_KEYS)[number], string | null> {
  return {
    q: f.q.trim() ? f.q : null,
    assignee: f.assignee,
    labels: f.labels.length ? f.labels.join(",") : null,
    priority: f.priorities.length ? f.priorities.join(",") : null,
  };
}

export function hasActiveFilters(f: TaskFilters): boolean {
  return Boolean(f.q.trim() || f.assignee || f.labels.length || f.priorities.length);
}

export function countActiveFilters(f: TaskFilters): number {
  return (f.q.trim() ? 1 : 0) + (f.assignee ? 1 : 0) + (f.labels.length ? 1 : 0) + (f.priorities.length ? 1 : 0);
}

export type FilterContext = {
  currentUserId: string | null;
  /** When provided, label ids not in this set (e.g. deleted labels in a stale URL) are ignored. */
  knownLabelIds?: ReadonlySet<string>;
};

/** Returns the top-level tasks that satisfy ALL active filter categories. */
export function filterTasks(
  tasks: readonly TaskItem[],
  filters: TaskFilters,
  ctx: FilterContext
): TaskItem[] {
  const top = tasks.filter((t) => !t.parentTaskId);
  if (!hasActiveFilters(filters)) return top;

  const subtitles = new Map<string, string[]>();
  for (const t of tasks) {
    if (t.parentTaskId) {
      subtitles.set(t.parentTaskId, [...(subtitles.get(t.parentTaskId) ?? []), t.title]);
    }
  }

  const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
  const labels = ctx.knownLabelIds
    ? filters.labels.filter((id) => ctx.knownLabelIds!.has(id))
    : filters.labels;

  return top.filter((task) => {
    if (terms.length > 0) {
      const haystack = [task.title, task.description ?? "", ...(subtitles.get(task.id) ?? [])]
        .join("\n")
        .toLowerCase();
      if (!terms.every((term) => haystack.includes(term))) return false;
    }

    if (filters.assignee) {
      const wanted = filters.assignee === "me" ? ctx.currentUserId : filters.assignee;
      if (filters.assignee === "unassigned") {
        if (task.assigneeId) return false;
      } else if (!wanted || task.assigneeId !== wanted) {
        return false;
      }
    }

    if (labels.length > 0 && !labels.some((id) => task.labelIds.includes(id))) return false;
    if (filters.priorities.length > 0 && !filters.priorities.includes(task.priority)) return false;
    return true;
  });
}
