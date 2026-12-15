import { afterEach, describe, expect, it } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { optimisticTaskOptions, type TaskItem } from "./useTasks";
import { applyMove, computeMove } from "../lib/move";
import { clearToasts, getToasts } from "@/lib/toast";

const task = (id: string, listId: string, position: number): TaskItem => ({
  id,
  boardId: "b1",
  listId,
  title: id,
  position,
  isCompleted: false,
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
