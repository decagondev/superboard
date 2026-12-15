import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { tasks } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { createTaskSchema, moveTaskSchema } from "@shared/validators/board";
import { getPositionBetween, needsRebalance } from "@shared/utils/fractional-index";
import type { AppEnv } from "../../types";

export const tasksRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .post("/", zValidator("json", createTaskSchema), async (c) => {
    const db = c.get("db");
    const body = c.req.valid("json");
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
    const taskId = c.req.param("taskId");
    const { targetListId, prevPosition, nextPosition } = c.req.valid("json");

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

    // Wave 1 S12: Trigger atomic db.batch() rebalance when rebalanceRequired === true
    return c.json({
      taskId,
      listId: targetListId,
      position: nextPos,
      rebalanceRequired,
    });
  });
