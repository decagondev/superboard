import { rebalancePositions, sortByPosition } from "./fractional-index";

/**
 * Plans an atomic re-spacing of one ordered collection after `movedId` has been dropped
 * directly after the sibling at `prevPosition` (or first when `prevPosition` is null).
 *
 * `siblings` must NOT contain the moved item. Every item, including the moved one, is
 * assigned a clean multiple of POSITION_STEP while preserving the exact visual order.
 */
export function planRebalance<T extends { id: string; position: number }>(
  siblings: readonly T[],
  movedId: string,
  prevPosition: number | null | undefined
): Array<{ id: string; position: number }> {
  const sorted = sortByPosition(siblings.filter((s) => s.id !== movedId));
  const insertAt =
    prevPosition == null
      ? 0
      : sorted.reduce((count, s) => (s.position <= prevPosition ? count + 1 : count), 0);

  const ordered = [...sorted.slice(0, insertAt), { id: movedId }, ...sorted.slice(insertAt)];
  return rebalancePositions(ordered);
}
