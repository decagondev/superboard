import { describe, it, expect } from "vitest";
import {
  POSITION_STEP,
  getPositionBetween,
  needsRebalance,
  rebalancePositions,
} from "./fractional-index";

describe("fractional-index", () => {
  it("returns default step for an empty list", () => {
    expect(getPositionBetween(null, null)).toBe(POSITION_STEP);
  });

  it("appends after the last item", () => {
    expect(getPositionBetween(2048, null)).toBe(3072);
  });

  it("prepends before the first item", () => {
    expect(getPositionBetween(null, 1024)).toBe(512);
  });

  it("computes midpoint between two items", () => {
    expect(getPositionBetween(1024, 2048)).toBe(1536);
  });

  it("detects when rebalance is needed", () => {
    const pos = getPositionBetween(100, 100.001);
    expect(needsRebalance(pos, 100, 100.001)).toBe(true);
  });

  it("rebalances ordered items cleanly", () => {
    const res = rebalancePositions([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(res).toEqual([
      { id: "a", position: 1024 },
      { id: "b", position: 2048 },
      { id: "c", position: 3072 },
    ]);
  });
});
