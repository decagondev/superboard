import { sortByPosition } from "@shared/utils/fractional-index";
import type { TaskItem } from "../hooks/useTasks";

/** Cards that appear in Kanban columns (subtasks live inside their parent only). */
export function topLevelTasks(tasks: readonly TaskItem[]): TaskItem[] {
  return tasks.filter((t) => !t.parentTaskId);
}

export function subtasksOf(tasks: readonly TaskItem[], parentId: string): TaskItem[] {
  return sortByPosition(tasks.filter((t) => t.parentTaskId === parentId));
}

export type SubtaskProgress = { done: number; total: number };

export function subtaskProgress(tasks: readonly TaskItem[], parentId: string): SubtaskProgress {
  const subs = tasks.filter((t) => t.parentTaskId === parentId);
  return { done: subs.filter((t) => t.isCompleted).length, total: subs.length };
}
