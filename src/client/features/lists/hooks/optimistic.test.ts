import { afterEach, describe, expect, it } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { optimisticListOptions, type ListItem } from "./useLists";
import { applyReorder, computeReorder, type Reorder } from "@shared/utils/reorder";
import { clearToasts, getToasts } from "@/lib/toast";

const list = (id: string, position: number): ListItem => ({ id, boardId: "b1", title: id, position });
const seed = [list("a", 1024), list("b", 2048), list("c", 3072)];
const key = ["lists", "b1"];

afterEach(() => clearToasts());

describe("optimistic list reorder (RISK-04 regression)", () => {
  it("applies the new column order immediately", async () => {
    const client = new QueryClient();
    client.setQueryData(key, { lists: seed });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const move = computeReorder(seed, "a", "c", true)!;

    const observer = new MutationObserver(
      client,
      optimisticListOptions(client, "b1", async (_move: Reorder) => { await gate; return {}; }, applyReorder, "failed")
    );
    const pending = observer.mutate(move);
    await new Promise((r) => setTimeout(r, 0));
    const during = client.getQueryData<{ lists: ListItem[] }>(key)!.lists;
    expect(during.find((l) => l.id === "a")?.position).toBe(4096);
    release();
    await pending;
    expect(getToasts()).toHaveLength(0);
  });

  it("restores the previous order and toasts when the server rejects", async () => {
    const client = new QueryClient();
    client.setQueryData(key, { lists: seed });
    const move = computeReorder(seed, "c", "a", false)!;

    const observer = new MutationObserver(
      client,
      optimisticListOptions(
        client,
        "b1",
        async (_move: Reorder): Promise<object> => { throw new Error("boom"); },
        applyReorder,
        "Couldn't move the list. It has been put back."
      )
    );
    await expect(observer.mutate(move)).rejects.toThrow("boom");
    expect(client.getQueryData<{ lists: ListItem[] }>(key)!.lists).toEqual(seed);
    expect(getToasts().map((t) => t.message)).toEqual(["Couldn't move the list. It has been put back."]);
  });
});
