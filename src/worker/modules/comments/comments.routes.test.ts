import { describe, it, expect } from "vitest";
import { createCommentSchema } from "@shared/validators/comment";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";

type Env = Parameters<typeof api>[0];

async function makeTask(env: Env, cookie: string, workspaceId: string, title = "T", boardName = "Sprint") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name: boardName });
  const boardId = board.json.board.id as string;
  const list = await api(env, cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  const task = await api(env, cookie, "/api/tasks", "POST", { boardId, listId: list.json.list.id, title });
  return { boardId, taskId: task.json.task.id as string };
}

const post = (env: Env, cookie: string, taskId: string, body: unknown) =>
  api(env, cookie, `/api/tasks/${taskId}/comments`, "POST", { body });

describe("Comment validator (S17 unit)", () => {
  it("trims and bounds the body", () => {
    expect(createCommentSchema.safeParse({ body: "  hi " }).data?.body).toBe("hi");
    expect(createCommentSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: "x".repeat(5001) }).success).toBe(false);
    expect(createCommentSchema.safeParse({}).success).toBe(false);
  });
});

describe("Comments API (S17)", () => {
  it("posts and lists comments chronologically with author names (smoke)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const { taskId } = await makeTask(env, adminCookie, workspaceId);

      const first = await post(env, adminCookie, taskId, "  First! ");
      expect(first.status).toBe(201);
      expect(first.json.comment).toMatchObject({ body: "First!", authorName: "Admin User" });
      // rapid-fire posts land in the same second: order must still be insertion order
      for (const text of ["second", "third", "fourth", "fifth"]) {
        expect((await post(env, guestCookie, taskId, text)).status).toBe(201);
      }

      const list = await api(env, adminCookie, `/api/tasks/${taskId}/comments`);
      expect(list.status).toBe(200);
      expect(list.json.comments.map((c: { body: string }) => c.body)).toEqual([
        "First!",
        "second",
        "third",
        "fourth",
        "fifth",
      ]);
      expect(list.json.comments[1].authorName).toBe("Guest User");
      expect(typeof list.json.comments[0].createdAt).toBe("string");
    } finally {
      d1.close();
    }
  });

  it("validates input and 404s unknown tasks", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      expect((await post(env, adminCookie, taskId, "   ")).status).toBe(400);
      expect((await post(env, adminCookie, taskId, "x".repeat(5001))).status).toBe(400);
      expect((await api(env, adminCookie, `/api/tasks/${taskId}/comments`, "POST", {})).status).toBe(400);
      expect((await post(env, adminCookie, "nope", "hi")).status).toBe(404);
      expect((await api(env, adminCookie, "/api/tasks/nope/comments")).status).toBe(404);
      expect((await api(env, adminCookie, `/api/tasks/${taskId}/comments/nope`, "DELETE")).status).toBe(404);
      expect((await api(env, "", `/api/tasks/${taskId}/comments`)).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("only lets the author delete a comment, even over admins (server-side enforcement)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const byGuest = (await post(env, guestCookie, taskId, "mine")).json.comment.id as string;

      // the workspace admin is not the author
      const adminDelete = await api(env, adminCookie, `/api/tasks/${taskId}/comments/${byGuest}`, "DELETE");
      expect(adminDelete.status).toBe(403);
      const count = () => (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM comments").get() as { n: number }).n;
      expect(count()).toBe(1);

      const own = await api(env, guestCookie, `/api/tasks/${taskId}/comments/${byGuest}`, "DELETE");
      expect(own.status).toBe(200);
      expect(count()).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("scopes deletes to the task in the URL and blocks cross-tenant access (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const a = await makeTask(env, adminCookie, workspaceId, "A", "Board A");
      const b = await makeTask(env, adminCookie, workspaceId, "B", "Board B");
      const onA = (await post(env, adminCookie, a.taskId, "on A")).json.comment.id as string;

      // right comment id, wrong task in the URL -> not found, nothing deleted
      expect((await api(env, adminCookie, `/api/tasks/${b.taskId}/comments/${onA}`, "DELETE")).status).toBe(404);

      // an outsider (not in the workspace) can't read, write or delete
      expect((await api(env, guestCookie, `/api/tasks/${a.taskId}/comments`)).status).toBe(403);
      expect((await post(env, guestCookie, a.taskId, "hijack")).status).toBe(403);
      expect((await api(env, guestCookie, `/api/tasks/${a.taskId}/comments/${onA}`, "DELETE")).status).toBe(403);

      const rows = d1.sqlite.prepare("SELECT body FROM comments").all() as Array<{ body: string }>;
      expect(rows).toEqual([{ body: "on A" }]);
    } finally {
      d1.close();
    }
  });

  it("stores markup verbatim (rendering escapes it) and cascades with the task", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const payload = "<script>alert(1)</script> **bold**";
      const res = await post(env, adminCookie, taskId, payload);
      expect(res.json.comment.body).toBe(payload);

      await api(env, adminCookie, `/api/tasks/${taskId}`, "DELETE");
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM comments").get() as { n: number }).n).toBe(0);
    } finally {
      d1.close();
    }
  });
});
