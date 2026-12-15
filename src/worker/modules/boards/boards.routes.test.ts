import { describe, it, expect } from "vitest";
import { updateBoardSchema, createBoardSchema } from "@shared/validators/board";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";

describe("Board validators (S07 unit)", () => {
  it("rejects empty updates, bad colors and blank names", () => {
    expect(updateBoardSchema.safeParse({}).success).toBe(false);
    expect(updateBoardSchema.safeParse({ color: "red" }).success).toBe(false);
    expect(updateBoardSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(updateBoardSchema.safeParse({ isFavorite: true }).success).toBe(true);
    expect(createBoardSchema.safeParse({ workspaceId: "w", name: "  Roadmap  " }).data?.name).toBe("Roadmap");
  });
});

describe("Boards API (S07)", () => {
  it("supports full create / read / update / favorite / delete lifecycle (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const a = await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "Alpha", color: "#10b981" });
      expect(a.status).toBe(201);
      expect(a.json.board.color).toBe("#10b981");
      const b = await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "Beta" });
      expect(b.json.board.color).toBe("#3b82f6");

      const bad = await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "X", color: "nope" });
      expect(bad.status).toBe(400);

      const one = await api(env, adminCookie, `/api/boards/${a.json.board.id}`);
      expect(one.status).toBe(200);
      expect(one.json.board.name).toBe("Alpha");

      const rename = await api(env, adminCookie, `/api/boards/${a.json.board.id}`, "PATCH", { name: "Alpha 2", color: "#ef4444" });
      expect(rename.status).toBe(200);
      expect(rename.json.board).toMatchObject({ name: "Alpha 2", color: "#ef4444", isFavorite: false });

      // favorite pins to the top of the list
      const star = await api(env, adminCookie, `/api/boards/${b.json.board.id}`, "PATCH", { isFavorite: true });
      expect(star.json.board.isFavorite).toBe(true);
      const list = await api(env, adminCookie, `/api/boards?workspaceId=${workspaceId}`);
      expect(list.json.boards.map((x: { name: string }) => x.name)).toEqual(["Beta", "Alpha 2"]);

      const empty = await api(env, adminCookie, `/api/boards/${a.json.board.id}`, "PATCH", {});
      expect(empty.status).toBe(400);

      const del = await api(env, adminCookie, `/api/boards/${a.json.board.id}`, "DELETE");
      expect(del.status).toBe(200);
      expect((await api(env, adminCookie, `/api/boards/${a.json.board.id}`)).status).toBe(404);
      const after = await api(env, adminCookie, `/api/boards?workspaceId=${workspaceId}`);
      expect(after.json.boards).toHaveLength(1);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace read/update/delete of boards (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const created = await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "Private" });
      const id = created.json.board.id as string;

      expect((await api(env, guestCookie, `/api/boards/${id}`)).status).toBe(403);
      expect((await api(env, guestCookie, `/api/boards/${id}`, "PATCH", { name: "Pwned" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/boards/${id}`, "DELETE")).status).toBe(403);
      expect((await api(env, guestCookie, `/api/boards?workspaceId=${workspaceId}`)).status).toBe(403);

      // un-scoped list only ever returns boards from the caller's own workspaces
      const mine = await api(env, guestCookie, "/api/boards");
      expect(mine.json.boards).toEqual([]);

      const still = await api(env, adminCookie, `/api/boards/${id}`);
      expect(still.json.board.name).toBe("Private");
    } finally {
      d1.close();
    }
  });

  it("lets members edit and favorite boards but only admins delete them", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const created = await api(env, adminCookie, "/api/boards", "POST", { workspaceId, name: "Shared" });
      const id = created.json.board.id as string;

      const mk = await api(env, guestCookie, "/api/boards", "POST", { workspaceId, name: "By member" });
      expect(mk.status).toBe(201);
      expect((await api(env, guestCookie, `/api/boards/${id}`, "PATCH", { isFavorite: true })).status).toBe(200);

      const memberDelete = await api(env, guestCookie, `/api/boards/${id}`, "DELETE");
      expect(memberDelete.status).toBe(403);
      expect((await api(env, adminCookie, `/api/boards/${id}`)).status).toBe(200);

      expect((await api(env, adminCookie, `/api/boards/${id}`, "DELETE")).status).toBe(200);
    } finally {
      d1.close();
    }
  });

  it("returns 404 for unknown boards and requires authentication", async () => {
    const { d1, env, adminCookie } = await setupTwoUsers();
    try {
      expect((await api(env, adminCookie, "/api/boards/nope")).status).toBe(404);
      expect((await api(env, adminCookie, "/api/boards/nope", "DELETE")).status).toBe(404);
      expect((await api(env, "", "/api/boards")).status).toBe(401);
    } finally {
      d1.close();
    }
  });
});
