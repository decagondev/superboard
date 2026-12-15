import { getPositionBetween, sortByPosition } from "@shared/utils/fractional-index";
import type { TaskItem } from "../hooks/useTasks";

export type MoveResult = {
  taskId: string;
  targetListId: string;
  prevPosition: number | null;
  nextPosition: number | null;
  /** Position computed client-side; the server derives the same value from prev/next. */
  position: number;
};

/**
 * Pure drag-and-drop maths. Works out where `taskId` lands when dropped on `overTaskId`
 * (placed before it, or after it when `placeAfter`) or at the end of `targetListId` when
 * `overTaskId` is null. Returns null when the drop would not change anything.
 */
export function computeMove(
  tasks: readonly TaskItem[],
  taskId: string,
  targetListId: string,
  overTaskId: string | null,
  placeAfter = false
): MoveResult | null {
  const task = tasks.find((t) => t.id === taskId);
  if (!task || overTaskId === taskId) return null;

  const target = sortByPosition(
    tasks.filter((t) => t.listId === targetListId && t.id !== taskId)
  );

  let index = target.length;
  if (overTaskId) {
    const overIndex = target.findIndex((t) => t.id === overTaskId);
    if (overIndex === -1) return null;
    index = overIndex + (placeAfter ? 1 : 0);
  }

  const prev = target[index - 1];
  const next = target[index];

  if (task.listId === targetListId) {
    const original = sortByPosition(tasks.filter((t) => t.listId === task.listId));
    const at = original.findIndex((t) => t.id === taskId);
    if (original[at - 1]?.id === prev?.id && original[at + 1]?.id === next?.id) {
      return null;
    }
  }

  const prevPosition = prev?.position ?? null;
  const nextPosition = next?.position ?? null;
  return {
    taskId,
    targetListId,
    prevPosition,
    nextPosition,
    position: getPositionBetween(prevPosition, nextPosition),
  };
}

export function applyMove(tasks: TaskItem[], move: MoveResult): TaskItem[] {
  return tasks.map((t) =>
    t.id === move.taskId
      ? { ...t, listId: move.targetListId, position: move.position }
      : t
  );
}
