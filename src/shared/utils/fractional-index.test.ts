import { describe, it, expect } from "vitest";
import {
  MIN_POSITION_GAP,
  POSITION_STEP,
  getPositionBetween,
  needsRebalance,
  rebalancePositions,
  sortByPosition,
} from "./fractional-index";

describe("fractional-index (S03)", () => {
  it("returns default step for an empty list (null, undefined, mixed)", () => {
    expect(getPositionBetween(null, null)).toBe(POSITION_STEP);
    expect(getPositionBetween(undefined, undefined)).toBe(POSITION_STEP);
    expect(getPositionBetween(null, undefined)).toBe(POSITION_STEP);
  });

  it("appends after the last item", () => {
    expect(getPositionBetween(2048, null)).toBe(3072);
    expect(getPositionBetween(0, undefined)).toBe(1024);
  });

  it("prepends before a positive first item using halving", () => {
    expect(getPositionBetween(null, 1024)).toBe(512);
    expect(getPositionBetween(undefined, 512)).toBe(256);
  });

  it("prepends safely before zero or negative positions", () => {
    expect(getPositionBetween(null, 0)).toBe(-POSITION_STEP);
    expect(getPositionBetween(null, -100)).toBe(-100 - POSITION_STEP);
  });

  it("computes midpoint between two items", () => {
    expect(getPositionBetween(1024, 2048)).toBe(1536);
    expect(getPositionBetween(100, 101)).toBe(100.5);
  });

  it("rejects inverted bounds (prev > next)", () => {
    expect(() => getPositionBetween(2048, 1024)).toThrow(/Invalid bounds/);
  });

  it("rejects non-finite bounds (NaN / Infinity)", () => {
    expect(() => getPositionBetween(Number.NaN, 1024)).toThrow(/Invalid prev/);
    expect(() => getPositionBetween(1024, Number.POSITIVE_INFINITY)).toThrow(
      /Invalid next/
    );
  });

  it("returns false for needsRebalance when gaps are healthy", () => {
    const pos = getPositionBetween(1024, 2048);
    expect(needsRebalance(pos, 1024, 2048)).toBe(false);
    expect(needsRebalance(1024, null, 2048)).toBe(false);
    expect(needsRebalance(2048, 1024, null)).toBe(false);
  });

  it("detects when rebalance is needed near prev, next, or on equal bounds", () => {
    const pos = getPositionBetween(100, 100.001);
    expect(needsRebalance(pos, 100, 100.001)).toBe(true);
    expect(needsRebalance(100 + MIN_POSITION_GAP / 2, 100, 200)).toBe(true);
    expect(needsRebalance(200 - MIN_POSITION_GAP / 2, 100, 200)).toBe(true);
    expect(needsRebalance(100, 100, 100)).toBe(true);
    expect(needsRebalance(Number.NaN, 100, 200)).toBe(true);
  });

  it("triggers rebalance after repeated midpoint insertions in the same slot (RISK-03 regression)", () => {
    let prev = 1024;
    const next = 2048;
    let triggeredAt = -1;

    for (let i = 1; i <= 30; i++) {
      const mid = getPositionBetween(prev, next);
      expect(mid).toBeGreaterThan(prev);
      expect(mid).toBeLessThan(next);
      if (needsRebalance(mid, prev, next)) {
        triggeredAt = i;
        break;
      }
      prev = mid;
    }

    expect(triggeredAt).toBeGreaterThan(15);
    expect(triggeredAt).toBeLessThanOrEqual(25);
  });

  it("triggers rebalance after repeated head prepends", () => {
    let first = POSITION_STEP;
    let triggered = false;
    for (let i = 0; i < 30; i++) {
      const nextFirst = getPositionBetween(null, first);
      expect(nextFirst).toBeLessThan(first);
      if (needsRebalance(nextFirst, null, first)) {
        triggered = true;
        break;
      }
      first = nextFirst;
    }
    expect(triggered).toBe(true);
  });

  it("rebalances ordered items cleanly back to multiples of POSITION_STEP", () => {
    expect(rebalancePositions([])).toEqual([]);
    const res = rebalancePositions([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(res).toEqual([
      { id: "a", position: 1024 },
      { id: "b", position: 2048 },
      { id: "c", position: 3072 },
    ]);
  });

  it("sorts deterministically by position and id tie-breaker without mutating input", () => {
    const input = [
      { id: "t3", position: 2048 },
      { id: "t2", position: 1024 },
      { id: "t1", position: 1024 },
      { id: "t0", position: 512 },
    ];
    const sorted = sortByPosition(input);
    expect(sorted.map((x) => x.id)).toEqual(["t0", "t1", "t2", "t3"]);
    expect(input[0].id).toBe("t3");
  });

  it("preserves exact visual order across rebalance cycle", () => {
    let items = [
      { id: "a", position: 1024 },
      { id: "b", position: 2048 },
      { id: "c", position: 3072 },
    ];
    // Simulate inserting 25 cards between a and b
    let prevPos = items[0].position;
    const nextPos = items[1].position;
    for (let i = 0; i < 25; i++) {
      const pos = getPositionBetween(prevPos, nextPos);
      items.push({ id: `x${String(i).padStart(2, "0")}`, position: pos });
      prevPos = pos;
    }
    const orderedIds = sortByPosition(items).map((i) => i.id);
    const rebalanced = rebalancePositions(sortByPosition(items));
    expect(rebalanced.map((i) => i.id)).toEqual(orderedIds);
    expect(rebalanced[0].position).toBe(1024);
    expect(rebalanced[1].position).toBe(2048);
  });
});
