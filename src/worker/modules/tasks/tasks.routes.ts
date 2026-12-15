import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { tasks } from "../../db/schema";
import { getBoardForMember } from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import { createTaskSchema, moveTaskSchema } from "@shared/validators/board";
import { getPositionBetween, needsRebalance } from "@shared/utils/fractional-index";
import type { AppEnv } from "../../types";

export const tasksRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .post("/", zValidator("json", createTaskSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const body = c.req.valid("json");

    const access = await getBoardForMember(db, body.boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const now = new Date();
    const task = {
      id: body.id ?? nanoid(),
      boardId: body.boardId,
      listId: body.listId,
      parentTaskId: body.parentTaskId ?? null,
      title: body.title,
      position: body.position,
      priority: "medium" as const,
      isCompleted: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(tasks).values(task);
    return c.json({ task }, 201);
  })
  .patch("/:taskId/move", zValidator("json", moveTaskSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const { targetListId, prevPosition, nextPosition } = c.req.valid("json");

    const [existing] = await db
      .select()
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (!existing) {
      return c.json({ error: "Task not found" }, 404);
    }

    const access = await getBoardForMember(db, existing.boardId, userId);
    if (access.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const nextPos = getPositionBetween(prevPosition, nextPosition);
    const rebalanceRequired = needsRebalance(nextPos, prevPosition, nextPosition);

    await db
      .update(tasks)
      .set({
        listId: targetListId,
        position: nextPos,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));

    return c.json({
      taskId,
      listId: targetListId,
      position: nextPos,
      rebalanceRequired,
    });
  });
