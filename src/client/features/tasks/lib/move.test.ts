import { describe, it, expect } from "vitest";
import { applyMove, computeMove } from "./move";
import type { TaskItem } from "../hooks/useTasks";

const t = (id: string, listId: string, position: number): TaskItem => ({
  id,
  boardId: "b",
  listId,
  parentTaskId: null,
  labelIds: [],
  assigneeId: null,
  title: id,
  position,
  isCompleted: false,
  description: null,
  priority: "medium",
  dueDate: null,
});

const tasks = [
  t("a", "todo", 1024),
  t("b", "todo", 2048),
  t("c", "todo", 3072),
  t("x", "done", 1024),
  t("y", "done", 2048),
];

describe("computeMove (S10 unit)", () => {
  it("reorders within a list: drag first card after the last one", () => {
    const m = computeMove(tasks, "a", "todo", "c", true)!;
    expect(m).toMatchObject({ prevPosition: 3072, nextPosition: null, position: 4096 });
  });

  it("reorders within a list: drag last card before the first one", () => {
    const m = computeMove(tasks, "c", "todo", "a", false)!;
    expect(m).toMatchObject({ prevPosition: null, nextPosition: 1024, position: 512 });
  });

  it("drops between two cards using the midpoint", () => {
    const m = computeMove(tasks, "c", "todo", "b", false)!;
    expect(m).toMatchObject({ prevPosition: 1024, nextPosition: 2048, position: 1536 });
  });

  it("moves across lists before and after a target card", () => {
    const before = computeMove(tasks, "a", "done", "y", false)!;
    expect(before).toMatchObject({ targetListId: "done", prevPosition: 1024, nextPosition: 2048 });
    const after = computeMove(tasks, "a", "done", "y", true)!;
    expect(after).toMatchObject({ targetListId: "done", prevPosition: 2048, nextPosition: null, position: 3072 });
  });

  it("drops into an empty list or at the end of a list when there is no target card", () => {
    const withEmpty = computeMove(tasks, "a", "empty", null)!;
    expect(withEmpty).toMatchObject({ prevPosition: null, nextPosition: null, position: 1024 });
    const end = computeMove(tasks, "a", "done", null)!;
    expect(end).toMatchObject({ prevPosition: 2048, nextPosition: null, position: 3072 });
  });

  it("returns null for no-ops, self-drops and unknown ids", () => {
    expect(computeMove(tasks, "a", "todo", "a")).toBeNull();
    expect(computeMove(tasks, "b", "todo", "a", true)).toBeNull(); // already right after "a"
    expect(computeMove(tasks, "b", "todo", "c", false)).toBeNull(); // already right before "c"
    expect(computeMove(tasks, "c", "todo", null)).toBeNull(); // already last
    expect(computeMove(tasks, "missing", "todo", null)).toBeNull();
    expect(computeMove(tasks, "a", "todo", "missing")).toBeNull();
  });

  it("applyMove updates only the moved card", () => {
    const m = computeMove(tasks, "a", "done", "y", true)!;
    const next = applyMove(tasks, m);
    expect(next.find((x) => x.id === "a")).toMatchObject({ listId: "done", position: 3072 });
    expect(next.filter((x) => x.id !== "a")).toEqual(tasks.filter((x) => x.id !== "a"));
  });
});
