import { describe, expect, it } from "vitest";
import { addGuestAsMember, api, setupTwoUsers } from "../test-utils/api";

/**
 * Timestamps are stored at one-second resolution, so rows created together tie constantly.
 * Every list that sorts by time must then fall back to insertion order, otherwise results flip
 * between runs (this showed up as swapping members in screenshots and as a flaky test).
 * Each test forces a tie by giving every row the same timestamp, then checks the order is stable.
 */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);

describe("deterministic ordering when timestamps tie (regression)", () => {
  it("lists workspace members owner-first (insertion order)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId);
      d1.sqlite.prepare("UPDATE workspace_members SET joined_at = 1000").run();
      for (let i = 0; i < 5; i++) {
        const res = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members`);
        expect(res.json.members.map((m: { name: string }) => m.name)).toEqual(["Admin User", "Guest User"]);
      }
    } finally {
      d1.close();
    }
  });

  it("lists boards in creation order after favourites", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      for (const name of ["First", "Second", "Third"]) await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name });
      d1.sqlite.prepare("UPDATE boards SET created_at = 1000").run();
      const list = await api(env, adminCookie, `/api/boards?workspaceId=${workspaceId}`);
      expect(list.json.boards.map((b: { name: string }) => b.name)).toEqual(["First", "Second", "Third"]);
      await api(env, adminCookie, `/api/boards/${list.json.boards[2].id}`, "PATCH", { isFavorite: true });
      const after = await api(env, adminCookie, `/api/boards?workspaceId=${workspaceId}`);
      expect(after.json.boards.map((b: { name: string }) => b.name)).toEqual(["Third", "First", "Second"]);
    } finally {
      d1.close();
    }
  });

  it("lists a user's workspaces in creation order", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      for (const name of ["Alpha", "Beta", "Gamma"]) await api(env, adminCookie, "/api/workspaces", "POST", { name });
      d1.sqlite.prepare("UPDATE workspaces SET created_at = 1000").run();
      const list = await api(env, adminCookie, "/api/workspaces");
      expect(list.json.workspaces.map((w: { name: string }) => w.name)).toEqual(["Admin User's Workspace", "Alpha", "Beta", "Gamma"]);
    } finally {
      d1.close();
    }
  });

  it("lists pending invites newest-first", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      for (const email of ["a@example.com", "b@example.com", "c@example.com"]) {
        await api(env, adminCookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email });
      }
      d1.sqlite.prepare("UPDATE workspace_invites SET created_at = 1000").run();
      const res = await api(env, adminCookie, `/api/workspaces/${workspaceId}/members`);
      expect(res.json.invites.map((i: { email: string }) => i.email)).toEqual(["c@example.com", "b@example.com", "a@example.com"]);
    } finally {
      d1.close();
    }
  });

  it("lists attachments in upload order", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const board = (await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "B" })).json.board.id as string;
      const list = (await api(env, adminCookie, "/api/lists", "POST", { boardId: board, title: "L" })).json.list.id as string;
      const taskId = (await api(env, adminCookie, "/api/tasks", "POST", { boardId: board, listId: list, title: "T" })).json.task.id as string;
      const { default: app } = await import("../index");
      for (const name of ["one.png", "two.png", "three.png", "four.png"]) {
        const form = new FormData();
        form.set("file", new File([PNG as unknown as ArrayBuffer], name, { type: "image/png" }));
        await app.request(`http://localhost:5173/api/tasks/${taskId}/attachments`, { method: "POST", headers: { cookie: adminCookie }, body: form }, env);
      }
      d1.sqlite.prepare("UPDATE attachments SET created_at = 1000").run();
      const res = await api(env, adminCookie, `/api/tasks/${taskId}/attachments`);
      expect(res.json.attachments.map((a: { fileName: string }) => a.fileName)).toEqual(["one.png", "two.png", "three.png", "four.png"]);
    } finally {
      d1.close();
    }
  });
});
