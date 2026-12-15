import { describe, expect, it } from "vitest";
import { applyReorder, computeReorder } from "./reorder";

const lists = [
  { id: "a", position: 1024 },
  { id: "b", position: 2048 },
  { id: "c", position: 3072 },
];

describe("computeReorder (S11 unit)", () => {
  it("moves a column to the far right", () => {
    expect(computeReorder(lists, "a", "c", true)).toEqual({
      id: "a",
      prevPosition: 3072,
      nextPosition: null,
      position: 4096,
    });
  });

  it("moves a column to the far left", () => {
    expect(computeReorder(lists, "c", "a", false)).toMatchObject({
      prevPosition: null,
      nextPosition: 1024,
      position: 512,
    });
  });

  it("drops between two columns using the midpoint", () => {
    expect(computeReorder(lists, "c", "b", false)).toMatchObject({
      prevPosition: 1024,
      nextPosition: 2048,
      position: 1536,
    });
  });

  it("returns null for no-ops and unknown ids", () => {
    expect(computeReorder(lists, "a", "a")).toBeNull();
    expect(computeReorder(lists, "b", "a", true)).toBeNull();
    expect(computeReorder(lists, "b", "c", false)).toBeNull();
    expect(computeReorder(lists, "x", "a")).toBeNull();
    expect(computeReorder(lists, "a", "x")).toBeNull();
  });

  it("is order-independent for unsorted input and applyReorder only touches one item", () => {
    const shuffled = [lists[2], lists[0], lists[1]];
    const move = computeReorder(shuffled, "a", "c", true)!;
    expect(move.position).toBe(4096);
    const next = applyReorder(shuffled, move);
    expect(next.find((l) => l.id === "a")?.position).toBe(4096);
    expect(next.filter((l) => l.id !== "a")).toEqual(shuffled.filter((l) => l.id !== "a"));
  });
});
