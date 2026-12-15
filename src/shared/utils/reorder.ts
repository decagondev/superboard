import { getPositionBetween, sortByPosition } from "./fractional-index";

export type Reorder = {
  id: string;
  prevPosition: number | null;
  nextPosition: number | null;
  /** Position computed client-side; the server derives the same value from prev/next. */
  position: number;
};

/**
 * Computes where `id` lands when dropped on `overId` (before it, or after it when `placeAfter`)
 * within a single ordered collection. Returns null when nothing would change.
 */
export function computeReorder<T extends { id: string; position: number }>(
  items: readonly T[],
  id: string,
  overId: string,
  placeAfter = false
): Reorder | null {
  if (id === overId) return null;
  const sorted = sortByPosition(items);
  const from = sorted.findIndex((i) => i.id === id);
  if (from === -1) return null;

  const rest = sorted.filter((i) => i.id !== id);
  const overIndex = rest.findIndex((i) => i.id === overId);
  if (overIndex === -1) return null;

  const index = overIndex + (placeAfter ? 1 : 0);
  const prev = rest[index - 1];
  const next = rest[index];
  if (sorted[from - 1]?.id === prev?.id && sorted[from + 1]?.id === next?.id) {
    return null;
  }

  const prevPosition = prev?.position ?? null;
  const nextPosition = next?.position ?? null;
  return { id, prevPosition, nextPosition, position: getPositionBetween(prevPosition, nextPosition) };
}

export function applyReorder<T extends { id: string; position: number }>(
  items: T[],
  move: Reorder
): T[] {
  return items.map((i) => (i.id === move.id ? { ...i, position: move.position } : i));
}
