import { describe, it, expect } from "vitest";
import { createListSchema, updateListSchema } from "@shared/validators/list";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";

describe("List validators (S08 unit)", () => {
  it("trims titles and rejects empty or non-finite input", () => {
    expect(createListSchema.safeParse({ boardId: "b", title: "  To Do " }).data?.title).toBe("To Do");
    expect(createListSchema.safeParse({ boardId: "b", title: "  " }).success).toBe(false);
    expect(createListSchema.safeParse({ boardId: "b", title: "x", position: Infinity }).success).toBe(false);
    expect(updateListSchema.safeParse({}).success).toBe(false);
    expect(updateListSchema.safeParse({ position: 12.5 }).success).toBe(true);
  });
});

async function makeBoard(env: Parameters<typeof api>[0], cookie: string, workspaceId: string) {
  const res = await api(env, cookie, "/api/boards", "POST", { workspaceId, name: "Sprint" });
  return res.json.board.id as string;
}

describe("Lists API (S08)", () => {
  it("creates, orders, renames and deletes lists by fractional position (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);

      const empty = await api(env, adminCookie, `/api/lists?boardId=${boardId}`);
      expect(empty.status).toBe(200);
      expect(empty.json.lists).toEqual([]);

      const todo = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "To Do" });
      const doing = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Doing" });
      const done = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" });
      expect(todo.status).toBe(201);
      expect(todo.json.list.position).toBe(1024);
      expect(doing.json.list.position).toBe(2048);
      expect(done.json.list.position).toBe(3072);

      // move "Done" between the first two lists via fractional position
      const move = await api(env, adminCookie, `/api/lists/${done.json.list.id}`, "PATCH", { position: 1536 });
      expect(move.status).toBe(200);

      const rename = await api(env, adminCookie, `/api/lists/${todo.json.list.id}`, "PATCH", { title: "  Backlog " });
      expect(rename.json.list.title).toBe("Backlog");

      const ordered = await api(env, adminCookie, `/api/lists?boardId=${boardId}`);
      expect(ordered.json.lists.map((l: { title: string }) => l.title)).toEqual(["Backlog", "Done", "Doing"]);

      expect((await api(env, adminCookie, `/api/lists/${doing.json.list.id}`, "DELETE")).status).toBe(200);
      const left = await api(env, adminCookie, `/api/lists?boardId=${boardId}`);
      expect(left.json.lists).toHaveLength(2);
    } finally {
      d1.close();
    }
  });

  it("validates payloads", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      expect((await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "" })).status).toBe(400);
      expect((await api(env, adminCookie, "/api/lists")).status).toBe(400);
      const list = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "A" });
      expect((await api(env, adminCookie, `/api/lists/${list.json.list.id}`, "PATCH", {})).status).toBe(400);
      expect((await api(env, adminCookie, "/api/lists/nope", "PATCH", { title: "x" })).status).toBe(404);
      expect((await api(env, adminCookie, "/api/lists/nope", "DELETE")).status).toBe(404);
      expect((await api(env, adminCookie, "/api/lists", "POST", { boardId: "nope", title: "x" })).status).toBe(404);
      expect((await api(env, "", `/api/lists?boardId=${boardId}`)).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace list access (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      const list = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Secret" });
      const listId = list.json.list.id as string;

      expect((await api(env, guestCookie, `/api/lists?boardId=${boardId}`)).status).toBe(403);
      expect((await api(env, guestCookie, "/api/lists", "POST", { boardId, title: "Hijack" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/lists/${listId}`, "PATCH", { title: "Pwned" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/lists/${listId}`, "DELETE")).status).toBe(403);

      const intact = await api(env, adminCookie, `/api/lists?boardId=${boardId}`);
      expect(intact.json.lists.map((l: { title: string }) => l.title)).toEqual(["Secret"]);
    } finally {
      d1.close();
    }
  });

  it("lets workspace members manage lists and cascades deletion with the board", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const boardId = await makeBoard(env, adminCookie, workspaceId);

      const byMember = await api(env, guestCookie, "/api/lists", "POST", { boardId, title: "Member list" });
      expect(byMember.status).toBe(201);
      expect((await api(env, guestCookie, `/api/lists/${byMember.json.list.id}`, "PATCH", { title: "Renamed" })).status).toBe(200);

      await api(env, adminCookie, `/api/boards/${boardId}`, "DELETE");
      const rows = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM lists").get() as { n: number };
      expect(rows.n).toBe(0);
    } finally {
      d1.close();
    }
  });
});


describe("List move persistence (S11)", () => {
  it("reorders columns via fractional positions and persists them (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      const ids: string[] = [];
      for (const title of ["A", "B", "C"]) {
        const r = await api(env, adminCookie, "/api/lists", "POST", { boardId, title });
        ids.push(r.json.list.id);
      }

      // C between A (1024) and B (2048)
      const mid = await api(env, adminCookie, `/api/lists/${ids[2]}/move`, "PATCH", {
        prevPosition: 1024,
        nextPosition: 2048,
      });
      expect(mid.status).toBe(200);
      expect(mid.json).toMatchObject({ listId: ids[2], position: 1536, rebalanced: false });

      // A to the end
      const end = await api(env, adminCookie, `/api/lists/${ids[0]}/move`, "PATCH", { prevPosition: 2048 });
      expect(end.json.position).toBe(3072);

      const ordered = await api(env, adminCookie, `/api/lists?boardId=${boardId}`);
      expect(ordered.json.lists.map((l: { title: string }) => l.title)).toEqual(["C", "B", "A"]);
    } finally {
      d1.close();
    }
  });

  it("validates bounds, flags rebalance and 404s unknown lists", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      const l = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "A" });
      const id = l.json.list.id as string;

      expect((await api(env, adminCookie, `/api/lists/${id}/move`, "PATCH", { prevPosition: 9, nextPosition: 1 })).status).toBe(400);
      const tight = await api(env, adminCookie, `/api/lists/${id}/move`, "PATCH", { prevPosition: 1, nextPosition: 1.0005 });
      expect(tight.json.rebalanced).toBe(true);
      expect((await api(env, adminCookie, "/api/lists/nope/move", "PATCH", {})).status).toBe(404);
    } finally {
      d1.close();
    }
  });

  it("blocks moving another workspace's list (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      const l = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "A" });
      const id = l.json.list.id as string;

      expect((await api(env, guestCookie, `/api/lists/${id}/move`, "PATCH", { prevPosition: 5000 })).status).toBe(403);
      const row = d1.sqlite.prepare("SELECT position FROM lists WHERE id = ?").get(id) as { position: number };
      expect(row.position).toBe(1024);
    } finally {
      d1.close();
    }
  });
});


describe("List position rebalancing (S12 / RISK-03 regression)", () => {
  it("survives 40 repeated column inserts between the same neighbours and preserves exact order", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const boardId = await makeBoard(env, adminCookie, workspaceId);
      const create = async (title: string) =>
        (await api(env, adminCookie, "/api/lists", "POST", { boardId, title })).json.list.id as string;
      const fetchSorted = async () =>
        (await api(env, adminCookie, `/api/lists?boardId=${boardId}`)).json.lists as Array<{
          id: string;
          title: string;
          position: number;
        }>;

      const aId = await create("A");
      await create("B");

      const expected: string[] = [];
      let rebalances = 0;
      for (let i = 1; i <= 40; i++) {
        const id = await create(`N${i}`);
        const others = (await fetchSorted()).filter((l) => l.id !== id);
        const a = others.find((l) => l.id === aId)!;
        const after = others[others.indexOf(a) + 1];

        const res = await api(env, adminCookie, `/api/lists/${id}/move`, "PATCH", {
          prevPosition: a.position,
          nextPosition: after.position,
        });
        expect(res.status).toBe(200);
        expected.unshift(`N${i}`);

        const now = await fetchSorted();
        expect(now.map((l) => l.title)).toEqual(["A", ...expected, "B"]);
        for (let k = 1; k < now.length; k++) {
          expect(now[k].position).toBeGreaterThan(now[k - 1].position);
        }
        if (res.json.rebalanced) {
          rebalances++;
          now.forEach((l, idx) => expect(l.position).toBe((idx + 1) * 1024));
        }
      }
      expect(rebalances).toBeGreaterThan(0);
    } finally {
      d1.close();
    }
  });
});
