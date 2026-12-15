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
