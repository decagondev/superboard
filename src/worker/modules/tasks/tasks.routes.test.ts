import { describe, it, expect } from "vitest";
import { createTaskSchema, updateTaskSchema } from "@shared/validators/board";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";

type Env = Parameters<typeof api>[0];

describe("Task validators (S09 unit)", () => {
  it("trims titles, makes position optional and rejects empty updates", () => {
    const ok = createTaskSchema.safeParse({ boardId: "b", listId: "l", title: "  Ship it " });
    expect(ok.success).toBe(true);
    expect(ok.data?.title).toBe("Ship it");
    expect(createTaskSchema.safeParse({ boardId: "b", listId: "l", title: " " }).success).toBe(false);
    expect(createTaskSchema.safeParse({ boardId: "b", listId: "l", title: "x", position: NaN }).success).toBe(false);
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ isCompleted: true }).success).toBe(true);
  });

  it("validates S13 fields: priority enum, real calendar due dates, description size", () => {
    expect(updateTaskSchema.safeParse({ priority: "urgent" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ priority: "critical" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: "2026-12-24" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ dueDate: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ dueDate: "2026-02-31" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: "24/12/2026" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: "2026-12-24T10:00:00Z" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ assigneeId: "u1" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ assigneeId: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ assigneeId: "" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ description: null }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ description: "x".repeat(10_001) }).success).toBe(false);
  });
});

async function makeBoardWithList(env: Env, cookie: string, workspaceId: string, name = "Sprint") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name });
  const boardId = board.json.board.id as string;
  const list = await api(env, cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  return { boardId, listId: list.json.list.id as string };
}

describe("Tasks API (S09)", () => {
  it("quick-adds with a client NanoID, toggles completion and deletes (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);

      const a = await api(env, adminCookie, "/api/tasks", "POST", { id: "client-id-1", boardId, listId, title: "First" });
      expect(a.status).toBe(201);
      expect(a.json.task.id).toBe("client-id-1");
      expect(a.json.task.position).toBe(1024);
      expect(a.json.task.isCompleted).toBe(false);

      // server appends when no position is supplied
      const b = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Second" });
      expect(b.json.task.position).toBe(2048);

      const toggle = await api(env, adminCookie, "/api/tasks/client-id-1", "PATCH", { isCompleted: true });
      expect(toggle.status).toBe(200);
      expect(toggle.json.task.isCompleted).toBe(true);
      const untoggle = await api(env, adminCookie, "/api/tasks/client-id-1", "PATCH", { isCompleted: false });
      expect(untoggle.json.task.isCompleted).toBe(false);

      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(list.json.tasks.map((t: { title: string }) => t.title)).toEqual(["First", "Second"]);

      expect((await api(env, adminCookie, "/api/tasks/client-id-1", "DELETE")).status).toBe(200);
      const after = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(after.json.tasks).toHaveLength(1);
    } finally {
      d1.close();
    }
  });

  it("validates payloads and rejects duplicate client ids", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      expect((await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "" })).status).toBe(400);
      expect((await api(env, adminCookie, "/api/tasks")).status).toBe(400);
      await api(env, adminCookie, "/api/tasks", "POST", { id: "dup", boardId, listId, title: "A" });
      expect((await api(env, adminCookie, "/api/tasks", "POST", { id: "dup", boardId, listId, title: "B" })).status).toBe(409);
      expect((await api(env, adminCookie, "/api/tasks/dup", "PATCH", {})).status).toBe(400);
      expect((await api(env, adminCookie, "/api/tasks/nope", "PATCH", { title: "x" })).status).toBe(404);
      expect((await api(env, adminCookie, "/api/tasks/nope", "DELETE")).status).toBe(404);
      expect((await api(env, "", `/api/tasks?boardId=${boardId}`)).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace task access (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const task = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Secret" });
      const taskId = task.json.task.id as string;

      expect((await api(env, guestCookie, `/api/tasks?boardId=${boardId}`)).status).toBe(403);
      expect((await api(env, guestCookie, "/api/tasks", "POST", { boardId, listId, title: "Hijack" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/tasks/${taskId}`, "PATCH", { isCompleted: true })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/tasks/${taskId}`, "DELETE")).status).toBe(403);
      expect(
        (await api(env, guestCookie, `/api/tasks/${taskId}/move`, "PATCH", { targetListId: listId })).status
      ).toBe(403);

      const intact = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(intact.json.tasks).toHaveLength(1);
      expect(intact.json.tasks[0].isCompleted).toBe(false);
    } finally {
      d1.close();
    }
  });

  it("refuses to attach tasks to a list from a different board (BUG-003 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const mine = await makeBoardWithList(env, adminCookie, workspaceId, "Mine");
      // guest owns a separate workspace + board + list
      const guestWs = (await api(env, guestCookie, "/api/workspaces")).json.workspaces[0].id as string;
      const theirs = await makeBoardWithList(env, guestCookie, guestWs, "Theirs");

      // attacker (guest) uses their own board id but the admin's list id
      const injected = await api(env, guestCookie, "/api/tasks", "POST", {
        boardId: theirs.boardId,
        listId: mine.listId,
        title: "Injected",
      });
      expect(injected.status).toBe(404);

      // same-workspace, different board is also rejected
      const second = await makeBoardWithList(env, adminCookie, workspaceId, "Second");
      const wrongBoard = await api(env, adminCookie, "/api/tasks", "POST", {
        boardId: second.boardId,
        listId: mine.listId,
        title: "Wrong board",
      });
      expect(wrongBoard.status).toBe(404);

      const rows = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number };
      expect(rows.n).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("refuses to move a task into a list on another board (BUG-004 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const mine = await makeBoardWithList(env, adminCookie, workspaceId, "Mine");
      const guestWs = (await api(env, guestCookie, "/api/workspaces")).json.workspaces[0].id as string;
      const theirs = await makeBoardWithList(env, guestCookie, guestWs, "Theirs");

      const task = await api(env, adminCookie, "/api/tasks", "POST", { boardId: mine.boardId, listId: mine.listId, title: "Mine" });
      const taskId = task.json.task.id as string;

      const leak = await api(env, adminCookie, `/api/tasks/${taskId}/move`, "PATCH", { targetListId: theirs.listId });
      expect(leak.status).toBe(404);

      // legitimate move within the same board still works
      const other = await api(env, adminCookie, "/api/lists", "POST", { boardId: mine.boardId, title: "Done" });
      const ok = await api(env, adminCookie, `/api/tasks/${taskId}/move`, "PATCH", { targetListId: other.json.list.id });
      expect(ok.status).toBe(200);
      expect(ok.json.listId).toBe(other.json.list.id);

      const row = d1.sqlite.prepare("SELECT list_id FROM tasks WHERE id = ?").get(taskId) as { list_id: string };
      expect(row.list_id).toBe(other.json.list.id);
    } finally {
      d1.close();
    }
  });

  it("lets workspace members add and complete tasks, and cascades with list deletion", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);

      const t = await api(env, guestCookie, "/api/tasks", "POST", { boardId, listId, title: "By member" });
      expect(t.status).toBe(201);
      expect((await api(env, guestCookie, `/api/tasks/${t.json.task.id}`, "PATCH", { isCompleted: true })).status).toBe(200);

      await api(env, adminCookie, `/api/lists/${listId}`, "DELETE");
      const rows = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number };
      expect(rows.n).toBe(0);
    } finally {
      d1.close();
    }
  });
});


describe("Task move persistence (S10)", () => {
  it("persists listId + fractional position for within-list and cross-list moves (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const done = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" });
      const doneId = done.json.list.id as string;
      const ids: string[] = [];
      for (const title of ["A", "B", "C"]) {
        const r = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title });
        ids.push(r.json.task.id);
      }

      // within list: move C between A (1024) and B (2048)
      const within = await api(env, adminCookie, `/api/tasks/${ids[2]}/move`, "PATCH", {
        targetListId: listId,
        prevPosition: 1024,
        nextPosition: 2048,
      });
      expect(within.status).toBe(200);
      expect(within.json).toMatchObject({ listId, position: 1536, rebalanced: false });

      // cross list: move A to the empty "Done" list
      const cross = await api(env, adminCookie, `/api/tasks/${ids[0]}/move`, "PATCH", { targetListId: doneId });
      expect(cross.json).toMatchObject({ listId: doneId, position: 1024 });

      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      const byTitle = Object.fromEntries(
        list.json.tasks.map((t: { title: string; listId: string; position: number }) => [t.title, t])
      );
      expect(byTitle.A).toMatchObject({ listId: doneId, position: 1024 });
      expect(byTitle.C).toMatchObject({ listId, position: 1536 });
      expect(byTitle.B).toMatchObject({ listId, position: 2048 });
    } finally {
      d1.close();
    }
  });

  it("flags rebalanced when neighbours are too close and rejects inverted bounds", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const r = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "A" });
      const id = r.json.task.id as string;

      const tight = await api(env, adminCookie, `/api/tasks/${id}/move`, "PATCH", {
        targetListId: listId,
        prevPosition: 1,
        nextPosition: 1.0005,
      });
      expect(tight.status).toBe(200);
      expect(tight.json.rebalanced).toBe(true);

      const inverted = await api(env, adminCookie, `/api/tasks/${id}/move`, "PATCH", {
        targetListId: listId,
        prevPosition: 5,
        nextPosition: 1,
      });
      expect(inverted.status).toBe(400);

      expect((await api(env, adminCookie, "/api/tasks/nope/move", "PATCH", { targetListId: listId })).status).toBe(404);
    } finally {
      d1.close();
    }
  });
});


describe("Task position rebalancing (S12 / RISK-03 regression)", () => {
  it("survives 40 repeated inserts between the same neighbours and preserves exact order", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const create = async (title: string) =>
        (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title })).json.task.id as string;
      const fetchSorted = async () =>
        (await api(env, adminCookie, `/api/tasks?boardId=${boardId}`)).json.tasks as Array<{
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
        const others = (await fetchSorted()).filter((t) => t.id !== id);
        const a = others.find((t) => t.id === aId)!;
        const after = others[others.indexOf(a) + 1];

        const res = await api(env, adminCookie, `/api/tasks/${id}/move`, "PATCH", {
          targetListId: listId,
          prevPosition: a.position,
          nextPosition: after.position,
        });
        expect(res.status).toBe(200);
        expected.unshift(`N${i}`);

        const now = await fetchSorted();
        expect(now.map((t) => t.title)).toEqual(["A", ...expected, "B"]);
        // strictly increasing: no two cards ever share a position
        for (let k = 1; k < now.length; k++) {
          expect(now[k].position).toBeGreaterThan(now[k - 1].position);
        }
        if (res.json.rebalanced) {
          rebalances++;
          now.forEach((t, idx) => expect(t.position).toBe((idx + 1) * 1024));
          expect(res.json.position).toBe(now.find((t) => t.id === id)!.position);
        }
      }
      expect(rebalances).toBeGreaterThan(0);
    } finally {
      d1.close();
    }
  });

  it("rebalances the target list when moving across lists and leaves the source list untouched", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const other = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" });
      const otherId = other.json.list.id as string;

      const mk = async (lid: string, title: string, position: number) =>
        (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId: lid, title, position })).json.task.id as string;
      const src = await mk(listId, "Src", 7.5);
      const x = await mk(otherId, "X", 1);
      const y = await mk(otherId, "Y", 1.0004);

      const res = await api(env, adminCookie, `/api/tasks/${src}/move`, "PATCH", {
        targetListId: otherId,
        prevPosition: 1,
        nextPosition: 1.0004,
      });
      expect(res.json.rebalanced).toBe(true);

      const rows = d1.sqlite
        .prepare("SELECT title, list_id, position FROM tasks ORDER BY list_id, position")
        .all() as Array<{ title: string; list_id: string; position: number }>;
      const inOther = rows.filter((r) => r.list_id === otherId);
      expect(inOther.map((r) => r.title)).toEqual(["X", "Src", "Y"]);
      expect(inOther.map((r) => r.position)).toEqual([1024, 2048, 3072]);
      expect(rows.filter((r) => r.list_id === listId)).toHaveLength(0);
      expect([x, y]).toHaveLength(2);
    } finally {
      d1.close();
    }
  });

  it("heals tasks that already share an identical position", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const mk = async (title: string, position: number) =>
        (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title, position })).json.task.id as string;
      await mk("P", 5);
      await mk("Q", 5);
      const moved = await mk("Z", 99);

      const res = await api(env, adminCookie, `/api/tasks/${moved}/move`, "PATCH", {
        targetListId: listId,
        prevPosition: 5,
        nextPosition: 5,
      });
      expect(res.json.rebalanced).toBe(true);
      const rows = d1.sqlite.prepare("SELECT position FROM tasks ORDER BY position").all() as Array<{ position: number }>;
      expect(rows.map((r) => r.position)).toEqual([1024, 2048, 3072]);
    } finally {
      d1.close();
    }
  });
});

describe("Task detail fields (S13)", () => {
  it("persists description, priority and due date and returns them on the board list (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const created = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Spec" });
      const id = created.json.task.id as string;

      const patch = await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", {
        description: "## Plan\n- [ ] ship",
        priority: "urgent",
        dueDate: "2026-12-24",
      });
      expect(patch.status).toBe(200);
      expect(patch.json.task).toMatchObject({
        description: "## Plan\n- [ ] ship",
        priority: "urgent",
        dueDate: "2026-12-24T00:00:00.000Z",
      });

      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(list.json.tasks[0]).toMatchObject({ priority: "urgent", dueDate: "2026-12-24T00:00:00.000Z" });

      // partial update leaves the other fields alone
      await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { priority: "low" });
      const after = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(after.json.tasks[0]).toMatchObject({
        priority: "low",
        description: "## Plan\n- [ ] ship",
        dueDate: "2026-12-24T00:00:00.000Z",
      });
    } finally {
      d1.close();
    }
  });

  it("clears the due date, nulls blank descriptions and rejects invalid input", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const created = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Spec" });
      const id = created.json.task.id as string;
      await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { dueDate: "2026-01-02", description: "hello" });

      const cleared = await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { dueDate: null, description: "   " });
      expect(cleared.json.task.dueDate).toBeNull();
      expect(cleared.json.task.description).toBeNull();

      expect((await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { priority: "critical" })).status).toBe(400);
      expect((await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { dueDate: "2026-02-30" })).status).toBe(400);
      expect((await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { description: "x".repeat(10_001) })).status).toBe(400);
    } finally {
      d1.close();
    }
  });

  it("stores markdown/HTML verbatim (escaping is the renderer's job) and blocks cross-tenant edits", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const created = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Spec" });
      const id = created.json.task.id as string;
      const payload = "<script>alert(1)</script> **x**";
      const ok = await api(env, adminCookie, `/api/tasks/${id}`, "PATCH", { description: payload });
      expect(ok.json.task.description).toBe(payload);

      const denied = await api(env, guestCookie, `/api/tasks/${id}`, "PATCH", { description: "pwned", priority: "urgent" });
      expect(denied.status).toBe(403);
      const row = d1.sqlite.prepare("SELECT description, priority FROM tasks WHERE id = ?").get(id) as {
        description: string;
        priority: string;
      };
      expect(row).toEqual({ description: payload, priority: "medium" });
    } finally {
      d1.close();
    }
  });
});


describe("Subtasks (S14)", () => {
  async function mkTask(env: Env, cookie: string, boardId: string, listId: string, title: string, extra: object = {}) {
    const r = await api(env, cookie, "/api/tasks", "POST", { boardId, listId, title, ...extra });
    return r;
  }

  it("creates, toggles and deletes subtasks linked via parent_task_id (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const parent = (await mkTask(env, adminCookie, boardId, listId, "Parent")).json.task.id as string;
      const top2 = await mkTask(env, adminCookie, boardId, listId, "Other top-level");

      const s1 = await mkTask(env, adminCookie, boardId, listId, "Step 1", { parentTaskId: parent });
      const s2 = await mkTask(env, adminCookie, boardId, listId, "Step 2", { parentTaskId: parent });
      expect(s1.status).toBe(201);
      expect(s1.json.task.parentTaskId).toBe(parent);
      // positions are scoped to the sibling group, not the whole list
      expect(s1.json.task.position).toBe(1024);
      expect(s2.json.task.position).toBe(2048);
      expect(top2.json.task.position).toBe(2048);
      const top3 = await mkTask(env, adminCookie, boardId, listId, "Next top-level");
      expect(top3.json.task.position).toBe(3072);

      const toggle = await api(env, adminCookie, `/api/tasks/${s1.json.task.id}`, "PATCH", { isCompleted: true });
      expect(toggle.json.task.isCompleted).toBe(true);

      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      const subs = list.json.tasks.filter((t: { parentTaskId: string | null }) => t.parentTaskId === parent);
      expect(subs).toHaveLength(2);

      // deleting a subtask leaves the parent and sibling alone
      expect((await api(env, adminCookie, `/api/tasks/${s1.json.task.id}`, "DELETE")).status).toBe(200);
      const after = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(after.json.tasks.map((t: { title: string }) => t.title).sort()).toEqual(
        ["Next top-level", "Other top-level", "Parent", "Step 2"].sort()
      );
    } finally {
      d1.close();
    }
  });

  it("rejects nesting, wrong list, foreign parents and cross-tenant subtask creation", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const other = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" });
      const parent = (await mkTask(env, adminCookie, boardId, listId, "Parent")).json.task.id as string;
      const sub = (await mkTask(env, adminCookie, boardId, listId, "Sub", { parentTaskId: parent })).json.task.id as string;

      expect((await mkTask(env, adminCookie, boardId, listId, "Nested", { parentTaskId: sub })).status).toBe(400);
      expect(
        (await mkTask(env, adminCookie, boardId, other.json.list.id, "Wrong list", { parentTaskId: parent })).status
      ).toBe(400);
      expect((await mkTask(env, adminCookie, boardId, listId, "Ghost", { parentTaskId: "nope" })).status).toBe(404);

      const board2 = await makeBoardWithList(env, adminCookie, workspaceId, "Second");
      expect(
        (await mkTask(env, adminCookie, board2.boardId, board2.listId, "Foreign parent", { parentTaskId: parent })).status
      ).toBe(404);

      expect((await mkTask(env, guestCookie, boardId, listId, "Hijack", { parentTaskId: parent })).status).toBe(403);
      const rows = d1.sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number };
      expect(rows.n).toBe(2);
    } finally {
      d1.close();
    }
  });

  it("cascades parent deletion to its subtasks atomically (no orphans)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const parent = (await mkTask(env, adminCookie, boardId, listId, "Parent")).json.task.id as string;
      const keep = (await mkTask(env, adminCookie, boardId, listId, "Keep")).json.task.id as string;
      for (const n of ["a", "b", "c"]) {
        await mkTask(env, adminCookie, boardId, listId, `sub-${n}`, { parentTaskId: parent });
      }
      await mkTask(env, adminCookie, boardId, listId, "keep-sub", { parentTaskId: keep });

      expect((await api(env, adminCookie, `/api/tasks/${parent}`, "DELETE")).status).toBe(200);
      const rows = d1.sqlite.prepare("SELECT title FROM tasks ORDER BY title").all() as Array<{ title: string }>;
      expect(rows.map((r) => r.title)).toEqual(["Keep", "keep-sub"]);
      const orphans = d1.sqlite
        .prepare("SELECT COUNT(*) AS n FROM tasks WHERE parent_task_id IS NOT NULL AND parent_task_id NOT IN (SELECT id FROM tasks)")
        .get() as { n: number };
      expect(orphans.n).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("moves subtasks with their parent, forbids moving subtasks, and cascades list deletion", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const done = (await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" })).json.list.id as string;
      const parent = (await mkTask(env, adminCookie, boardId, listId, "Parent")).json.task.id as string;
      const sub = (await mkTask(env, adminCookie, boardId, listId, "Sub", { parentTaskId: parent })).json.task.id as string;

      expect((await api(env, adminCookie, `/api/tasks/${sub}/move`, "PATCH", { targetListId: done })).status).toBe(400);

      const moved = await api(env, adminCookie, `/api/tasks/${parent}/move`, "PATCH", { targetListId: done });
      expect(moved.status).toBe(200);
      const rows = d1.sqlite.prepare("SELECT title, list_id FROM tasks ORDER BY title").all() as Array<{ title: string; list_id: string }>;
      expect(rows).toEqual([
        { title: "Parent", list_id: done },
        { title: "Sub", list_id: done },
      ]);

      // the old list no longer owns the children, so deleting it must not delete them
      await api(env, adminCookie, `/api/lists/${listId}`, "DELETE");
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number }).n).toBe(2);
      // but deleting the new list removes parent and child together
      await api(env, adminCookie, `/api/lists/${done}`, "DELETE");
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get() as { n: number }).n).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("rebalancing a column never rewrites subtask positions (S12 interaction regression)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const a = (await mkTask(env, adminCookie, boardId, listId, "A", { position: 1 })).json.task.id as string;
      await mkTask(env, adminCookie, boardId, listId, "B", { position: 1.0004 });
      await mkTask(env, adminCookie, boardId, listId, "S", { parentTaskId: a, position: 7 });
      const x = (await mkTask(env, adminCookie, boardId, listId, "X", { position: 50 })).json.task.id as string;

      const res = await api(env, adminCookie, `/api/tasks/${x}/move`, "PATCH", {
        targetListId: listId,
        prevPosition: 1,
        nextPosition: 1.0004,
      });
      expect(res.json.rebalanced).toBe(true);

      const rows = d1.sqlite
        .prepare("SELECT title, position, parent_task_id FROM tasks ORDER BY parent_task_id IS NOT NULL, position")
        .all() as Array<{ title: string; position: number; parent_task_id: string | null }>;
      expect(rows.filter((r) => !r.parent_task_id).map((r) => [r.title, r.position])).toEqual([
        ["A", 1024],
        ["X", 2048],
        ["B", 3072],
      ]);
      expect(rows.find((r) => r.title === "S")?.position).toBe(7);
    } finally {
      d1.close();
    }
  });
});


describe("Task assignees (S16)", () => {
  async function ids(env: Env, adminCookie: string) {
    const admin = (await api(env, adminCookie, "/api/me")).json.user.id as string;
    return { admin };
  }

  it("assigns and unassigns workspace members, persisting through PATCH (smoke)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const guestId = (await api(env, guestCookie, "/api/me")).json.user.id as string;
      const { admin } = await ids(env, adminCookie);
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task;
      expect(task.assigneeId ?? null).toBeNull();

      const assign = await api(env, adminCookie, `/api/tasks/${task.id}`, "PATCH", { assigneeId: guestId });
      expect(assign.status).toBe(200);
      expect(assign.json.task.assigneeId).toBe(guestId);

      // the assignee (a plain member) can reassign too, and it shows on the board list
      const self = await api(env, guestCookie, `/api/tasks/${task.id}`, "PATCH", { assigneeId: admin });
      expect(self.json.task.assigneeId).toBe(admin);
      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(list.json.tasks[0].assigneeId).toBe(admin);

      const clear = await api(env, adminCookie, `/api/tasks/${task.id}`, "PATCH", { assigneeId: null });
      expect(clear.json.task.assigneeId).toBeNull();
    } finally {
      d1.close();
    }
  });

  it("rejects assigning someone outside the workspace (integrity regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const guestId = (await api(env, guestCookie, "/api/me")).json.user.id as string;
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id as string;

      // guest exists but is NOT a member of the admin's workspace
      expect((await api(env, adminCookie, `/api/tasks/${task}`, "PATCH", { assigneeId: guestId })).status).toBe(400);
      expect((await api(env, adminCookie, `/api/tasks/${task}`, "PATCH", { assigneeId: "no-such-user" })).status).toBe(400);
      const row = d1.sqlite.prepare("SELECT assignee_id FROM tasks WHERE id = ?").get(task) as { assignee_id: string | null };
      expect(row.assignee_id).toBeNull();
      // and the outsider cannot self-assign either
      expect((await api(env, guestCookie, `/api/tasks/${task}`, "PATCH", { assigneeId: guestId })).status).toBe(403);
    } finally {
      d1.close();
    }
  });

  it("unassigns a member's tasks when they are removed from the workspace (RISK-09 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const guestId = (await api(env, guestCookie, "/api/me")).json.user.id as string;
      const { admin } = await ids(env, adminCookie);

      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const t1 = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T1" })).json.task.id as string;
      const t2 = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T2" })).json.task.id as string;
      await api(env, adminCookie, `/api/tasks/${t1}`, "PATCH", { assigneeId: guestId });
      await api(env, adminCookie, `/api/tasks/${t2}`, "PATCH", { assigneeId: admin });

      // the guest is also an owner of their own workspace with their own assigned task
      // pick the guest's *personal* workspace explicitly: list order between workspaces is not guaranteed
      const guestWorkspaces = (await api(env, guestCookie, "/api/workspaces")).json.workspaces as Array<{ id: string }>;
      const guestWs = guestWorkspaces.find((w) => w.id !== workspaceId)!.id;
      const other = await makeBoardWithList(env, guestCookie, guestWs, "Mine");
      const own = (await api(env, guestCookie, "/api/tasks", "POST", { boardId: other.boardId, listId: other.listId, title: "Own" })).json.task.id as string;
      await api(env, guestCookie, `/api/tasks/${own}`, "PATCH", { assigneeId: guestId });

      const removed = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members/${guestId}`, "DELETE");
      expect(removed.status).toBe(200);

      const rows = d1.sqlite.prepare("SELECT title, assignee_id FROM tasks ORDER BY title").all() as Array<{
        title: string;
        assignee_id: string | null;
      }>;
      expect(rows).toEqual([
        { title: "Own", assignee_id: guestId }, // other workspace untouched
        { title: "T1", assignee_id: null }, // cleared
        { title: "T2", assignee_id: admin }, // other assignee untouched
      ]);
    } finally {
      d1.close();
    }
  });
});


describe("My Tasks inbox (S21)", () => {
  const d = (key: string) => key;

  async function seed() {
    const ctx = await setupTwoUsers();
    const { env, adminCookie, guestCookie, workspaceId } = ctx;
    await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
    const guestId = (await api(env, guestCookie, "/api/me")).json.user.id as string;
    const adminId = (await api(env, adminCookie, "/api/me")).json.user.id as string;
    return { ...ctx, guestId, adminId };
  }

  const mk = async (env: Env, cookie: string, boardId: string, listId: string, title: string) =>
    (await api(env, cookie, "/api/tasks", "POST", { boardId, listId, title })).json.task.id as string;

  it("returns my assigned tasks across boards and workspaces, grouped Overdue / Today / Upcoming / No Date (smoke)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId, guestId } = await seed();
    try {
      const a = await makeBoardWithList(env, adminCookie, workspaceId, "Board A");
      const b = await makeBoardWithList(env, adminCookie, workspaceId, "Board B");
      // a second workspace owned by the guest, with its own board
      const guestWorkspaces = (await api(env, guestCookie, "/api/workspaces")).json.workspaces as Array<{ id: string }>;
      const ownWs = guestWorkspaces.find((w) => w.id !== workspaceId)!.id;
      const c = await makeBoardWithList(env, guestCookie, ownWs, "Board C");

      const assign = async (id: string, dueDate: string | null, priority?: string) =>
        api(env, guestCookie, `/api/tasks/${id}`, "PATCH", { assigneeId: guestId, dueDate, ...(priority ? { priority } : {}) });

      const late = await mk(env, adminCookie, a.boardId, a.listId, "Late");
      const now = await mk(env, adminCookie, a.boardId, a.listId, "Due today");
      const soon = await mk(env, adminCookie, b.boardId, b.listId, "Soon");
      const whenever = await mk(env, adminCookie, b.boardId, b.listId, "Whenever");
      const mine = await mk(env, guestCookie, c.boardId, c.listId, "My own board task");
      await assign(late, d("2026-12-01"), "urgent");
      await assign(now, d("2026-12-14"));
      await assign(soon, d("2026-12-20"));
      await assign(whenever, null);
      await assign(mine, d("2026-12-10"));

      const res = await api(env, guestCookie, "/api/tasks/me?today=2026-12-14");
      expect(res.status).toBe(200);
      expect(res.json.today).toBe("2026-12-14");
      expect(res.json.total).toBe(5);
      const titles = (list: Array<{ title: string }>) => list.map((t) => t.title);
      expect(titles(res.json.groups.overdue)).toEqual(["Late", "My own board task"].sort((x, y) => (x === "Late" ? -1 : 1)));
      expect(titles(res.json.groups.today)).toEqual(["Due today"]);
      expect(titles(res.json.groups.upcoming)).toEqual(["Soon"]);
      expect(titles(res.json.groups.noDate)).toEqual(["Whenever"]);

      const first = res.json.groups.overdue[0];
      expect(first).toMatchObject({
        title: "Late",
        boardName: "Board A",
        workspaceId,
        listTitle: "To Do",
        priority: "urgent",
        dueDate: "2026-12-01T00:00:00.000Z",
      });
      expect(typeof first.boardColor).toBe("string");
      expect(typeof first.workspaceName).toBe("string");
    } finally {
      d1.close();
    }
  });

  it("excludes completed tasks, subtasks, other people's tasks and unassigned tasks", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId, guestId, adminId } = await seed();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const open = await mk(env, adminCookie, boardId, listId, "Open");
      const done = await mk(env, adminCookie, boardId, listId, "Done");
      const theirs = await mk(env, adminCookie, boardId, listId, "Admin's");
      await mk(env, adminCookie, boardId, listId, "Unassigned");
      const parent = await mk(env, adminCookie, boardId, listId, "Parent");
      const sub = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Sub", parentTaskId: parent })).json.task.id as string;

      await api(env, adminCookie, `/api/tasks/${open}`, "PATCH", { assigneeId: guestId });
      await api(env, adminCookie, `/api/tasks/${done}`, "PATCH", { assigneeId: guestId, isCompleted: true });
      await api(env, adminCookie, `/api/tasks/${theirs}`, "PATCH", { assigneeId: adminId });
      d1.sqlite.prepare("UPDATE tasks SET assignee_id = ? WHERE id = ?").run(guestId, sub); // no UI for this, but be defensive

      const res = await api(env, guestCookie, "/api/tasks/me?today=2026-12-14");
      expect(res.json.total).toBe(1);
      expect(res.json.groups.noDate.map((t: { title: string }) => t.title)).toEqual(["Open"]);

      const withDone = await api(env, guestCookie, "/api/tasks/me?today=2026-12-14&includeCompleted=true");
      expect(withDone.json.total).toBe(2);
    } finally {
      d1.close();
    }
  });

  it("never leaks tasks from workspaces the user no longer belongs to (RISK-06/09 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId, guestId } = await seed();
    try {
      const { boardId, listId } = await makeBoardWithList(env, adminCookie, workspaceId);
      const t = await mk(env, adminCookie, boardId, listId, "Secret roadmap");
      await api(env, adminCookie, `/api/tasks/${t}`, "PATCH", { assigneeId: guestId });
      expect((await api(env, guestCookie, "/api/tasks/me?today=2026-12-14")).json.total).toBe(1);

      // simulate a stale assignment surviving a membership change by bypassing the API cleanup
      d1.sqlite.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?").run(workspaceId, guestId);
      const after = await api(env, guestCookie, "/api/tasks/me?today=2026-12-14");
      expect(after.json.total).toBe(0);
      expect(JSON.stringify(after.json)).not.toContain("Secret roadmap");
    } finally {
      d1.close();
    }
  });

  it("validates the query, defaults 'today' to the server date, and requires auth", async () => {
    const { d1, env, adminCookie } = await seed();
    try {
      expect((await api(env, adminCookie, "/api/tasks/me?today=2026-02-31")).status).toBe(400);
      expect((await api(env, adminCookie, "/api/tasks/me?today=tomorrow")).status).toBe(400);
      expect((await api(env, adminCookie, "/api/tasks/me?includeCompleted=maybe")).status).toBe(400);
      const ok = await api(env, adminCookie, "/api/tasks/me");
      expect(ok.status).toBe(200);
      expect(ok.json.today).toBe(new Date().toISOString().slice(0, 10));
      expect(ok.json.groups).toEqual({ overdue: [], today: [], upcoming: [], noDate: [] });
      expect((await api(env, "", "/api/tasks/me")).status).toBe(401);
    } finally {
      d1.close();
    }
  });
});
