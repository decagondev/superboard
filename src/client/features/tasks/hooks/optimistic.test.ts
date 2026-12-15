import { afterEach, describe, expect, it, vi } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { applyTaskPatch, optimisticTaskOptions, type TaskItem } from "./useTasks";
import { applyMove, computeMove } from "../lib/move";
import { clearToasts, getToasts } from "@/lib/toast";

const task = (id: string, listId: string, position: number): TaskItem => ({
  id,
  boardId: "b1",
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

const seed = [task("a", "todo", 1024), task("b", "todo", 2048)];
const key = ["tasks", "b1"];

function setup() {
  const client = new QueryClient();
  client.setQueryData(key, { tasks: seed });
  return client;
}

afterEach(() => clearToasts());

describe("optimistic task mutations (RISK-04 regression)", () => {
  it("applies the move to the cache before the server answers", async () => {
    const client = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const move = computeMove(seed, "a", "done", null)!;

    const observer = new MutationObserver(
      client,
      optimisticTaskOptions(client, "b1", async () => { await gate; return { ok: true }; }, applyMove, "move failed")
    );
    const pending = observer.mutate(move);
    await new Promise((r) => setTimeout(r, 0));

    const during = client.getQueryData<{ tasks: TaskItem[] }>(key)!.tasks;
    expect(during.find((x) => x.id === "a")).toMatchObject({ listId: "done", position: 1024 });

    release();
    await pending;
    expect(getToasts()).toHaveLength(0);
  });

  it("rolls the cache back and shows an error toast when the API call fails", async () => {
    const client = setup();
    const move = computeMove(seed, "a", "done", null)!;

    const observer = new MutationObserver(
      client,
      optimisticTaskOptions(
        client,
        "b1",
        async () => { throw new Error("500"); },
        applyMove,
        "Couldn't move the card. It has been put back."
      )
    );
    await expect(observer.mutate(move)).rejects.toThrow("500");

    expect(client.getQueryData<{ tasks: TaskItem[] }>(key)!.tasks).toEqual(seed);
    expect(getToasts().map((t) => t.message)).toEqual(["Couldn't move the card. It has been put back."]);
  });
});

describe("applyTaskPatch (S13 unit)", () => {
  const base = task("a", "todo", 1024);

  it("mirrors the server's normalisation", () => {
    expect(applyTaskPatch(base, { title: "  New  " }).title).toBe("New");
    expect(applyTaskPatch(base, { description: "   " }).description).toBeNull();
    expect(applyTaskPatch(base, { description: "# hi" }).description).toBe("# hi");
    expect(applyTaskPatch(base, { dueDate: "2026-12-24" }).dueDate).toBe("2026-12-24T00:00:00.000Z");
    expect(applyTaskPatch({ ...base, dueDate: "2026-12-24T00:00:00.000Z" }, { dueDate: null }).dueDate).toBeNull();
    expect(applyTaskPatch(base, { priority: "urgent" }).priority).toBe("urgent");
  });

  it("leaves untouched fields alone", () => {
    const next = applyTaskPatch({ ...base, priority: "high" }, { isCompleted: true });
    expect(next).toMatchObject({ priority: "high", isCompleted: true, title: "a" });
  });

  it("rolls a failed drawer edit back and toasts", async () => {
    const client = new QueryClient();
    client.setQueryData(key, { tasks: seed });
    const observer = new MutationObserver(
      client,
      optimisticTaskOptions(
        client,
        "b1",
        async (_v: { taskId: string; priority: "urgent" }): Promise<object> => { throw new Error("nope"); },
        (tasks, v) => tasks.map((t) => (t.id === v.taskId ? applyTaskPatch(t, { priority: v.priority }) : t)),
        "Couldn't save your changes. The task was reverted."
      )
    );
    await expect(observer.mutate({ taskId: "a", priority: "urgent" })).rejects.toThrow("nope");
    expect(client.getQueryData<{ tasks: TaskItem[] }>(key)!.tasks).toEqual(seed);
    expect(getToasts()).toHaveLength(1);
  });
});


describe("cross-cache refresh (S21)", () => {
  it("also invalidates the My Tasks inbox whenever a task mutation settles, success or failure", async () => {
    for (const fail of [false, true]) {
      const client = setup();
      const spy = vi.spyOn(client, "invalidateQueries");
      const observer = new MutationObserver(
        client,
        optimisticTaskOptions(
          client,
          "b1",
          async (_v: { taskId: string }): Promise<object> => {
            if (fail) throw new Error("x");
            return {};
          },
          (tasks) => tasks,
          "failed"
        )
      );
      await observer.mutate({ taskId: "a" }).catch(() => undefined);
      const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
      expect(keys).toContain(JSON.stringify(["tasks", "b1"]));
      expect(keys).toContain(JSON.stringify(["my-tasks"]));
    }
  });
});
