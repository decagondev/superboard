/**
 * Floating-point midpoint fractional indexing for Kanban lists and tasks.
 * Shared between the Hono Worker and React optimistic UI.
 */

export const POSITION_STEP = 1024;
export const MIN_POSITION_GAP = 0.001;

/**
 * Computes a position between `prev` and `next` items.
 * - Both null/undefined: returns POSITION_STEP (first item in list)
 * - prev only: appends to end (prev + POSITION_STEP)
 * - next only: prepends to start (next / 2)
 * - both: midpoint between prev and next
 */
export function getPositionBetween(
  prev?: number | null,
  next?: number | null
): number {
  if (prev == null && next == null) {
    return POSITION_STEP;
  }
  if (prev == null && next != null) {
    return next / 2;
  }
  if (prev != null && next == null) {
    return prev + POSITION_STEP;
  }
  return (prev! + next!) / 2;
}

/**
 * Returns true if the newly computed position is too close to either neighbor,
 * signaling that the backend should atomically rebalance the list.
 */
export function needsRebalance(
  position: number,
  prev?: number | null,
  next?: number | null
): boolean {
  if (prev != null && Math.abs(position - prev) < MIN_POSITION_GAP) {
    return true;
  }
  if (next != null && Math.abs(next - position) < MIN_POSITION_GAP) {
    return true;
  }
  return false;
}

/**
 * Re-spaces an ordered list of item IDs back to clean multiples of POSITION_STEP.
 */
export function rebalancePositions<T extends { id: string }>(
  orderedItems: T[]
): Array<{ id: string; position: number }> {
  return orderedItems.map((item, idx) => ({
    id: item.id,
    position: (idx + 1) * POSITION_STEP,
  }));
}
