import { describe, expect, it } from "vitest";
import app from "../index";
import { addGuestAsMember, api, setupTwoUsers } from "../test-utils/api";
import type { Bindings } from "../types";

type Env = Parameters<typeof api>[0];
const ORIGIN = "http://localhost:5173";

async function makeBoard(env: Env, cookie: string, workspaceId: string, name = "Sprint") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name });
  const boardId = board.json.board.id as string;
  const list = await api(env, cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  return { boardId, listId: list.json.list.id as string };
}

/** Events for one board, as `scope` (or `scope:taskId`) strings, oldest first. */
const scopes = (rooms: { published: Array<{ boardId: string; event: unknown }> }, boardId: string) =>
  rooms.published
    .filter((p) => p.boardId === boardId)
    .map((p) => {
      const e = p.event as { type: string; scope?: string; taskId?: string };
      return e.type === "invalidate" ? (e.taskId ? `${e.scope}:${e.taskId}` : e.scope!) : e.type;
    });

function upgrade(env: Env, cookie: string | null, boardId: string, headers: Record<string, string> = {}) {
  return Promise.resolve(
    app.request(
      `${ORIGIN}/api/boards/${boardId}/ws`,
      { headers: { ...(cookie ? { cookie } : {}), Upgrade: "websocket", ...headers } },
      env as Bindings
    )
  );
}

describe("Realtime publishing (S23)", () => {
  it("publishes a lightweight invalidation for every kind of mutation, to the right board (smoke)", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      rooms.published.length = 0; // ignore board/list setup noise

      const adminId = (await api(env, adminCookie, "/api/me")).json.user.id as string;
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id as string;
      expect(scopes(rooms, boardId)).toEqual(["tasks"]);

      await api(env, adminCookie, `/api/tasks/${task}`, "PATCH", { priority: "high" });
      await api(env, adminCookie, `/api/tasks/${task}/move`, "PATCH", { targetListId: listId });
      const label = (await api(env, adminCookie, "/api/labels", "POST", { boardId, name: "Bug" })).json.label.id as string;
      await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [label] });
      await api(env, adminCookie, `/api/labels/${label}`, "PATCH", { name: "Defect" });
      await api(env, adminCookie, `/api/tasks/${task}/comments`, "POST", { body: "hi" });
      const done = await api(env, adminCookie, "/api/lists", "POST", { boardId, title: "Done" });
      await api(env, adminCookie, `/api/lists/${done.json.list.id}`, "PATCH", { title: "Shipped" });
      await api(env, adminCookie, `/api/lists/${done.json.list.id}/move`, "PATCH", { prevPosition: 1024 });

      expect(scopes(rooms, boardId)).toEqual([
        "tasks", // create
        "tasks", // patch
        "tasks", // move
        "labels", // label create
        "tasks", // set labels
        "labels", // label rename
        `comments:${task}`,
        "lists", // list create
        "lists", // list rename
        "lists", // list move
      ]);

      // attribution + minimal payload: only scope metadata, never titles or bodies
      const first = rooms.published[0].event as Record<string, unknown>;
      expect(first).toMatchObject({ v: 1, type: "invalidate", scope: "tasks", by: adminId });
      expect(JSON.stringify(rooms.published)).not.toMatch(/Defect|Shipped|"hi"|"T"/);
    } finally {
      d1.close();
    }
  });

  it("publishes the cascade-affecting deletes with every scope that changed", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      const label = (await api(env, adminCookie, "/api/labels", "POST", { boardId, name: "L" })).json.label.id as string;
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id as string;
      const comment = (await api(env, adminCookie, `/api/tasks/${task}/comments`, "POST", { body: "x" })).json.comment.id as string;

      rooms.published.length = 0;
      await api(env, adminCookie, `/api/tasks/${task}/comments/${comment}`, "DELETE");
      expect(scopes(rooms, boardId)).toEqual([`comments:${task}`]);

      rooms.published.length = 0;
      await api(env, adminCookie, `/api/labels/${label}`, "DELETE");
      expect(scopes(rooms, boardId)).toEqual(["labels", "tasks"]); // label removal also changes cards

      rooms.published.length = 0;
      await api(env, adminCookie, `/api/tasks/${task}`, "DELETE");
      expect(scopes(rooms, boardId)).toEqual(["tasks"]);

      rooms.published.length = 0;
      await api(env, adminCookie, `/api/lists/${listId}`, "DELETE");
      expect(scopes(rooms, boardId)).toEqual(["lists", "tasks"]); // cards go with the list

      rooms.published.length = 0;
      await api(env, adminCookie, `/api/boards/${boardId}`, "PATCH", { name: "Renamed" });
      await api(env, adminCookie, `/api/boards/${boardId}`, "DELETE");
      expect(rooms.published.map((p) => p.event)).toEqual([
        expect.objectContaining({ scope: "boards", workspaceId }),
        expect.objectContaining({ scope: "boards", workspaceId }),
      ]);
    } finally {
      d1.close();
    }
  });

  it("never mixes boards: an event only goes to the room of the board that changed", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const a = await makeBoard(env, adminCookie, workspaceId, "A");
      const b = await makeBoard(env, adminCookie, workspaceId, "B");
      rooms.published.length = 0;
      await api(env, adminCookie, "/api/tasks", "POST", { boardId: a.boardId, listId: a.listId, title: "On A" });
      expect(scopes(rooms, a.boardId)).toEqual(["tasks"]);
      expect(scopes(rooms, b.boardId)).toEqual([]);
    } finally {
      d1.close();
    }
  });

  it("publishes nothing for rejected requests (validation, auth, cross-tenant)", async () => {
    const { d1, env, rooms, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id as string;
      rooms.published.length = 0;

      expect((await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "" })).status).toBe(400);
      expect((await api(env, guestCookie, `/api/tasks/${task}`, "PATCH", { priority: "high" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/lists/${listId}`, "DELETE")).status).toBe(403);
      expect((await api(env, "", `/api/tasks/${task}`, "DELETE")).status).toBe(401);
      expect((await api(env, adminCookie, "/api/tasks/nope", "PATCH", { priority: "low" })).status).toBe(404);
      expect(rooms.published).toEqual([]);
    } finally {
      d1.close();
    }
  });

  it("a failing room never fails or loses the write", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      rooms.failPublish = true;
      const res = await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "Still saved" });
      expect(res.status).toBe(201);
      const list = await api(env, adminCookie, `/api/tasks?boardId=${boardId}`);
      expect(list.json.tasks.map((t: { title: string }) => t.title)).toEqual(["Still saved"]);
    } finally {
      d1.close();
    }
  });

  it("works unchanged when no Durable Object is bound (sync simply off)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const bare = { ...env, BOARD_ROOM: undefined } as Env;
      const { boardId, listId } = await makeBoard(bare, adminCookie, workspaceId);
      expect((await api(bare, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).status).toBe(201);
      expect((await upgrade(bare, adminCookie, boardId)).status).toBe(503);
    } finally {
      d1.close();
    }
  });

  it("closes a removed member's sockets by sending a kick to every board in the workspace", async () => {
    const { d1, env, rooms, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const guestId = (await api(env, guestCookie, "/api/me")).json.user.id as string;
      const a = await makeBoard(env, adminCookie, workspaceId, "A");
      const b = await makeBoard(env, adminCookie, workspaceId, "B");
      rooms.published.length = 0;

      expect((await api(env, adminCookie, `/api/workspaces/${workspaceId}/members/${guestId}`, "DELETE")).status).toBe(200);
      const kicks = rooms.published.filter((p) => (p.event as { type: string }).type === "kick");
      expect(kicks.map((k) => k.boardId).sort()).toEqual([a.boardId, b.boardId].sort());
      for (const k of kicks) expect(k.event).toEqual({ v: 1, type: "kick", userId: guestId });
    } finally {
      d1.close();
    }
  });
});

describe("Board WebSocket route (S23)", () => {
  it("hands an authenticated member's upgrade to the board's room with a trusted, server-set user header", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId } = await makeBoard(env, adminCookie, workspaceId);
      const adminId = (await api(env, adminCookie, "/api/me")).json.user.id as string;

      const res = await upgrade(env, adminCookie, boardId, { Origin: ORIGIN, "X-Gravity-User": "someone-else" });
      expect(res.status).toBe(200); // the fake room answers; a real one answers 101
      expect(rooms.upgrades).toEqual([{ boardId, user: adminId }]); // spoofed header was overwritten
    } finally {
      d1.close();
    }
  });

  it("requires an upgrade request, a session, and membership of the board's workspace", async () => {
    const { d1, env, rooms, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId } = await makeBoard(env, adminCookie, workspaceId);

      const plain = await Promise.resolve(app.request(`${ORIGIN}/api/boards/${boardId}/ws`, { headers: { cookie: adminCookie } }, env as Bindings));
      expect(plain.status).toBe(426);
      expect((await upgrade(env, null, boardId)).status).toBe(401);
      expect((await upgrade(env, guestCookie, boardId)).status).toBe(403); // another tenant
      expect((await upgrade(env, adminCookie, "no-such-board")).status).toBe(404);
      expect(rooms.upgrades).toEqual([]);
    } finally {
      d1.close();
    }
  });

  it("refuses cross-site WebSocket hijacking by checking Origin, but allows same-origin and non-browser clients", async () => {
    const { d1, env, rooms, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId } = await makeBoard(env, adminCookie, workspaceId);

      expect((await upgrade(env, adminCookie, boardId, { Origin: "https://evil.example" })).status).toBe(403);
      expect((await upgrade(env, adminCookie, boardId, { Origin: "http://localhost:5174" })).status).toBe(403); // other port
      expect((await upgrade(env, adminCookie, boardId, { Origin: "not a url" })).status).toBe(403);
      expect(rooms.upgrades).toEqual([]);

      expect((await upgrade(env, adminCookie, boardId, { Origin: ORIGIN })).status).toBe(200);
      expect((await upgrade(env, adminCookie, boardId)).status).toBe(200); // no Origin: not a browser
      expect(rooms.upgrades).toHaveLength(2);
    } finally {
      d1.close();
    }
  });
});
