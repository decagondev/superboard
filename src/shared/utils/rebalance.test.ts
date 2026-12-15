import { describe, expect, it } from "vitest";
import { planRebalance } from "./rebalance";
import { POSITION_STEP } from "./fractional-index";

const items = [
  { id: "a", position: 1 },
  { id: "b", position: 1.0004 },
  { id: "c", position: 1.0008 },
];

describe("planRebalance (S12 unit)", () => {
  it("respaces to clean multiples of POSITION_STEP and keeps order, inserting after prev", () => {
    const plan = planRebalance(items, "x", 1.0004);
    expect(plan.map((p) => p.id)).toEqual(["a", "b", "x", "c"]);
    expect(plan.map((p) => p.position)).toEqual([1, 2, 3, 4].map((n) => n * POSITION_STEP));
  });

  it("puts the moved item first when there is no previous neighbour", () => {
    expect(planRebalance(items, "x", null).map((p) => p.id)).toEqual(["x", "a", "b", "c"]);
  });

  it("appends when prev is the last item and ignores the moved id if present in siblings", () => {
    const plan = planRebalance([...items, { id: "x", position: 0.5 }], "x", 1.0008);
    expect(plan.map((p) => p.id)).toEqual(["a", "b", "c", "x"]);
  });

  it("heals exact duplicate positions deterministically (tie-break by id)", () => {
    const dupes = [
      { id: "b", position: 5 },
      { id: "a", position: 5 },
    ];
    const plan = planRebalance(dupes, "x", 5);
    expect(plan.map((p) => p.id)).toEqual(["a", "b", "x"]);
    expect(new Set(plan.map((p) => p.position)).size).toBe(3);
  });

  it("handles an empty collection", () => {
    expect(planRebalance([], "x", null)).toEqual([{ id: "x", position: POSITION_STEP }]);
  });
});
