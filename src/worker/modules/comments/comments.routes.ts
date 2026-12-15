import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { comments, users } from "../../db/schema";
import { getTaskForMember } from "../../lib/permissions";
import { publishChange } from "../../lib/realtime";
import { requireAuth } from "../../middleware/auth";
import { createCommentSchema } from "@shared/validators/comment";
import type { AppEnv } from "../../types";

/** Mounted under `/api/tasks`, so paths are `/api/tasks/:taskId/comments[...]`. */
export const commentsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/:taskId/comments", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const rows = await db
      .select({
        id: comments.id,
        taskId: comments.taskId,
        body: comments.body,
        createdAt: comments.createdAt,
        authorId: comments.authorId,
        authorName: users.name,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.taskId, taskId))
      // created_at has one-second resolution, so break ties by insertion order (rowid)
      // to keep rapid-fire comments strictly chronological.
      .orderBy(asc(comments.createdAt), sql`${comments}.rowid`);
    return c.json({ comments: rows });
  })
  .post("/:taskId/comments", zValidator("json", createCommentSchema), async (c) => {
    const db = c.get("db");
    const user = c.get("user")!;
    const taskId = c.req.param("taskId");
    const { body } = c.req.valid("json");

    const access = await getTaskForMember(db, taskId, user.id);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const comment = {
      id: nanoid(),
      taskId,
      authorId: user.id,
      authorName: user.name,
      body,
      createdAt: new Date(),
    };
    await db.insert(comments).values({
      id: comment.id,
      taskId,
      authorId: user.id,
      body,
      createdAt: comment.createdAt,
    });
    await publishChange(c, access.task.boardId, "comments", { taskId });
    return c.json({ comment }, 201);
  })
  .delete("/:taskId/comments/:commentId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const commentId = c.req.param("commentId");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // Scope by task so a comment id from another task/board can never be targeted via this URL.
    const [comment] = await db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.taskId, taskId)))
      .limit(1);
    if (!comment) {
      return c.json({ error: "Comment not found" }, 404);
    }
    if (comment.authorId !== userId) {
      return c.json({ error: "Only the author can delete this comment" }, 403);
    }

    await db.delete(comments).where(eq(comments.id, commentId));
    await publishChange(c, access.task.boardId, "comments", { taskId });
    return c.json({ deletedCommentId: commentId });
  });
