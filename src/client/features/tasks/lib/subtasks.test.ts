import { describe, expect, it } from "vitest";
import { subtaskProgress, subtasksOf, topLevelTasks } from "./subtasks";
import { buildNewTask, type TaskItem } from "../hooks/useTasks";

const t = (id: string, parentTaskId: string | null, position: number, isCompleted = false, listId = "l1"): TaskItem => ({
  id,
  boardId: "b",
  listId,
  parentTaskId,
  labelIds: [],
  assigneeId: null,
  title: id,
  position,
  isCompleted,
  description: null,
  priority: "medium",
  dueDate: null,
});

const tasks = [
  t("p1", null, 1024),
  t("p2", null, 2048),
  t("s2", "p1", 2048, true),
  t("s1", "p1", 1024, false),
  t("s3", "p1", 3072, true),
  t("o1", "p2", 1024),
];

describe("subtask helpers (S14 unit)", () => {
  it("keeps subtasks out of the top-level column list", () => {
    expect(topLevelTasks(tasks).map((x) => x.id)).toEqual(["p1", "p2"]);
  });

  it("returns a parent's subtasks in position order", () => {
    expect(subtasksOf(tasks, "p1").map((x) => x.id)).toEqual(["s1", "s2", "s3"]);
    expect(subtasksOf(tasks, "nope")).toEqual([]);
  });

  it("computes progress such as 2/3", () => {
    expect(subtaskProgress(tasks, "p1")).toEqual({ done: 2, total: 3 });
    expect(subtaskProgress(tasks, "p2")).toEqual({ done: 0, total: 1 });
    expect(subtaskProgress(tasks, "p-none")).toEqual({ done: 0, total: 0 });
  });

  it("buildNewTask appends within the right sibling group", () => {
    const sub = buildNewTask("b", "l1", "new sub", tasks, "p1");
    expect(sub).toMatchObject({ parentTaskId: "p1", position: 4096, listId: "l1" });
    const top = buildNewTask("b", "l1", "new top", tasks);
    expect(top).toMatchObject({ parentTaskId: null, position: 3072 });
  });
});
