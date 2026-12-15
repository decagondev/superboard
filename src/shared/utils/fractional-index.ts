/**
 * Floating-point midpoint fractional indexing for Kanban lists and tasks.
 * Shared between the Hono Worker and React optimistic UI.
 */

export const POSITION_STEP = 1024;
export const MIN_POSITION_GAP = 0.001;

function assertFiniteOptional(value: number | null | undefined, label: string): void {
  if (value != null && !Number.isFinite(value)) {
    throw new Error(`Invalid ${label} position: expected a finite number`);
  }
}

/**
 * Computes a position between `prev` and `next` items.
 * - Both null/undefined: returns POSITION_STEP (first item in list)
 * - prev only: appends to end (prev + POSITION_STEP)
 * - next only: prepends to start (next / 2 when next > 0, or next - POSITION_STEP otherwise)
 * - both: midpoint between prev and next (validates prev <= next)
 */
export function getPositionBetween(
  prev?: number | null,
  next?: number | null
): number {
  assertFiniteOptional(prev, "prev");
  assertFiniteOptional(next, "next");

  if (prev == null && next == null) {
    return POSITION_STEP;
  }
  if (prev == null && next != null) {
    return next > 0 ? next / 2 : next - POSITION_STEP;
  }
  if (prev != null && next == null) {
    return prev + POSITION_STEP;
  }
  if (prev! > next!) {
    throw new Error(`Invalid bounds: prev (${prev}) cannot exceed next (${next})`);
  }
  return (prev! + next!) / 2;
}

/**
 * Returns true if the newly computed position is too close to either neighbor
 * (or non-finite), signaling that the backend should atomically rebalance the list.
 */
export function needsRebalance(
  position: number,
  prev?: number | null,
  next?: number | null
): boolean {
  if (!Number.isFinite(position)) {
    return true;
  }
  if (prev != null && Math.abs(position - prev) < MIN_POSITION_GAP) {
    return true;
  }
  if (next != null && Math.abs(next - position) < MIN_POSITION_GAP) {
    return true;
  }
  return false;
}

/**
 * Deterministically sorts positioned items ascending, breaking exact ties by id.
 */
export function sortByPosition<T extends { id: string; position: number }>(
  items: readonly T[]
): T[] {
  return [...items].sort((a, b) => {
    if (a.position !== b.position) {
      return a.position - b.position;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Re-spaces an ordered list of item IDs back to clean multiples of POSITION_STEP.
 */
export function rebalancePositions<T extends { id: string }>(
  orderedItems: readonly T[]
): Array<{ id: string; position: number }> {
  return orderedItems.map((item, idx) => ({
    id: item.id,
    position: (idx + 1) * POSITION_STEP,
  }));
}
