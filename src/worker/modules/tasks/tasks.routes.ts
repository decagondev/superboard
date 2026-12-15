import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  boards,
  labels,
  lists,
  taskLabels,
  tasks,
  workspaceMembers,
  workspaces,
} from "../../db/schema";
import {
  getBoardForMember,
  getTaskForMember,
  getWorkspaceMembership,
} from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import {
  createTaskSchema,
  dueDateSchema,
  moveTaskSchema,
  updateTaskSchema,
} from "@shared/validators/board";
import { setTaskLabelsSchema } from "@shared/validators/label";
import { groupInbox } from "@shared/utils/inbox";
import { attachmentKeysForTasks, purgeObjects } from "../../lib/attachments";
import { publishChange } from "../../lib/realtime";
import { getPositionBetween, needsRebalance } from "@shared/utils/fractional-index";
import { planRebalance } from "@shared/utils/rebalance";
import type { AppEnv } from "../../types";

const myTasksQuerySchema = z.object({
  /** The caller's local calendar date; the server cannot know their time zone. */
  today: dueDateSchema.optional(),
  includeCompleted: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const tasksRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const boardId = c.req.query("boardId");
    if (!boardId) {
      return c.json({ error: "boardId query parameter is required" }, 400);
    }

    const access = await getBoardForMember(db, boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const rows = await db
      .select()
      .from(tasks)
      .where(eq(tasks.boardId, boardId))
      .orderBy(asc(tasks.position), asc(tasks.id));

    const assignments = await db
      .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
      .from(taskLabels)
      .innerJoin(labels, eq(labels.id, taskLabels.labelId))
      .where(eq(labels.boardId, boardId));
    const byTask = new Map<string, string[]>();
    for (const a of assignments) {
      byTask.set(a.taskId, [...(byTask.get(a.taskId) ?? []), a.labelId]);
    }
    return c.json({
      tasks: rows.map((t) => ({ ...t, labelIds: (byTask.get(t.id) ?? []).sort() })),
    });
  })
  .get("/me", zValidator("query", myTasksQuerySchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const { today, includeCompleted } = c.req.valid("query");
    const todayKey = today ?? new Date().toISOString().slice(0, 10);

    // Only top-level tasks on boards in workspaces the user currently belongs to.
    const rows = await db
      .select({
        id: tasks.id,
        boardId: tasks.boardId,
        listId: tasks.listId,
        title: tasks.title,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        isCompleted: tasks.isCompleted,
        boardName: boards.name,
        boardColor: boards.color,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        listTitle: lists.title,
      })
      .from(tasks)
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(lists, eq(lists.id, tasks.listId))
      .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
      .innerJoin(
        workspaceMembers,
        and(eq(workspaceMembers.workspaceId, boards.workspaceId), eq(workspaceMembers.userId, userId))
      )
      .where(
        and(
          eq(tasks.assigneeId, userId),
          isNull(tasks.parentTaskId),
          includeCompleted ? undefined : eq(tasks.isCompleted, false)
        )
      );

    const items = rows.map((r) => ({ ...r, dueDate: r.dueDate ? r.dueDate.toISOString() : null }));
    const groups = groupInbox(items, todayKey);
    return c.json({
      today: todayKey,
      total: items.length,
      groups,
    });
  })
  .post("/", zValidator("json", createTaskSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const body = c.req.valid("json");

    const access = await getBoardForMember(db, body.boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // BUG-003: the target list must belong to the (already authorised) board.
    const [list] = await db
      .select({ id: lists.id })
      .from(lists)
      .where(and(eq(lists.id, body.listId), eq(lists.boardId, body.boardId)))
      .limit(1);
    if (!list) {
      return c.json({ error: "List not found on this board" }, 404);
    }

    if (body.parentTaskId) {
      const [parent] = await db
        .select({ id: tasks.id, listId: tasks.listId, parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(and(eq(tasks.id, body.parentTaskId), eq(tasks.boardId, body.boardId)))
        .limit(1);
      if (!parent) {
        return c.json({ error: "Parent task not found on this board" }, 404);
      }
      // S14: checklists are one level deep and live in their parent's list.
      if (parent.parentTaskId) {
        return c.json({ error: "Subtasks cannot have subtasks" }, 400);
      }
      if (parent.listId !== body.listId) {
        return c.json({ error: "Subtask must be in its parent's list" }, 400);
      }
    }

    const id = body.id ?? nanoid();
    const [clash] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.id, id))
      .limit(1);
    if (clash) {
      return c.json({ error: "Task id already exists" }, 409);
    }

    let position = body.position;
    if (position === undefined) {
      const [last] = await db
        .select({ position: tasks.position })
        .from(tasks)
        .where(
          and(
            eq(tasks.listId, body.listId),
            body.parentTaskId
              ? eq(tasks.parentTaskId, body.parentTaskId)
              : isNull(tasks.parentTaskId)
          )
        )
        .orderBy(desc(tasks.position))
        .limit(1);
      position = getPositionBetween(last?.position ?? null, null);
    }

    const now = new Date();
    const task = {
      id,
      boardId: body.boardId,
      listId: body.listId,
      parentTaskId: body.parentTaskId ?? null,
      title: body.title,
      position,
      priority: "medium" as const,
      isCompleted: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(tasks).values(task);
    await publishChange(c, body.boardId, "tasks");
    return c.json({ task }, 201);
  })
  .patch("/:taskId", zValidator("json", updateTaskSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const body = c.req.valid("json");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // S16: assignees must belong to the task's workspace.
    if (body.assigneeId) {
      const member = await getWorkspaceMembership(db, access.board.workspaceId, body.assigneeId);
      if (!member) {
        return c.json({ error: "Assignee must be a member of this workspace" }, 400);
      }
    }

    const { description, dueDate, ...rest } = body;
    await db
      .update(tasks)
      .set({
        ...rest,
        ...(description !== undefined
          ? { description: description?.trim() ? description : null }
          : {}),
        ...(dueDate !== undefined
          ? { dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
    const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    await publishChange(c, access.task.boardId, "tasks");
    return c.json({ task });
  })
  .put("/:taskId/labels", zValidator("json", setTaskLabelsSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const labelIds = [...new Set(c.req.valid("json").labelIds)];

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // Like BUG-003: every label must belong to this task's board, never another tenant's.
    if (labelIds.length > 0) {
      const valid = await db
        .select({ id: labels.id })
        .from(labels)
        .where(and(eq(labels.boardId, access.task.boardId), inArray(labels.id, labelIds)));
      if (valid.length !== labelIds.length) {
        return c.json({ error: "Label not found on this board" }, 404);
      }
    }

    const clear = db.delete(taskLabels).where(eq(taskLabels.taskId, taskId));
    if (labelIds.length === 0) {
      await clear;
    } else {
      await db.batch([
        clear,
        db.insert(taskLabels).values(labelIds.map((labelId) => ({ taskId, labelId }))),
      ]);
    }
    await publishChange(c, access.task.boardId, "tasks");
    return c.json({ taskId, labelIds: [...labelIds].sort() });
  })
  .delete("/:taskId", async (c) => {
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

    // R2 objects are not covered by SQL cascades: collect their keys (task + subtasks) first.
    const objectKeys = await attachmentKeysForTasks(
      db,
      or(eq(tasks.id, taskId), eq(tasks.parentTaskId, taskId))
    );

    // parent_task_id has no FK (SQLite cannot add one in place), so cascade explicitly.
    await db.batch([
      db.delete(tasks).where(eq(tasks.parentTaskId, taskId)),
      db.delete(tasks).where(eq(tasks.id, taskId)),
    ]);
    await purgeObjects(c.env.ATTACHMENTS, objectKeys);
    await publishChange(c, access.task.boardId, "tasks");
    return c.json({ deletedTaskId: taskId });
  })
  .patch("/:taskId/move", zValidator("json", moveTaskSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const { targetListId, prevPosition, nextPosition } = c.req.valid("json");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    if (access.task.parentTaskId) {
      return c.json({ error: "Subtasks cannot be moved between lists" }, 400);
    }

    // BUG-004: a task may only move to a list on its own board.
    const [target] = await db
      .select({ id: lists.id })
      .from(lists)
      .where(and(eq(lists.id, targetListId), eq(lists.boardId, access.task.boardId)))
      .limit(1);
    if (!target) {
      return c.json({ error: "Target list not found on this board" }, 404);
    }

    // Subtasks keep their parent's list_id so list/board cascades stay correct.
    const syncChildren = db
      .update(tasks)
      .set({ listId: targetListId })
      .where(eq(tasks.parentTaskId, taskId));

    const nextPos = getPositionBetween(prevPosition, nextPosition);
    const rebalanced = needsRebalance(nextPos, prevPosition, nextPosition);
    const now = new Date();
    let finalPosition = nextPos;

    if (rebalanced) {
      // S12 / RISK-03: midpoint precision is exhausted, so re-space the whole target
      // list to clean multiples of 1024 in one atomic batch, preserving visual order.
      const siblings = await db
        .select({ id: tasks.id, position: tasks.position })
        .from(tasks)
        .where(
          and(
            eq(tasks.listId, targetListId),
            ne(tasks.id, taskId),
            isNull(tasks.parentTaskId)
          )
        );
      const plan = planRebalance(siblings, taskId, prevPosition);
      finalPosition = plan.find((p) => p.id === taskId)!.position;
      const [first, ...rest] = plan.map((p) =>
        db
          .update(tasks)
          .set(
            p.id === taskId
              ? { listId: targetListId, position: p.position, updatedAt: now }
              : { position: p.position }
          )
          .where(eq(tasks.id, p.id))
      );
      await db.batch([first, ...rest, syncChildren]);
    } else {
      await db.batch([
        db
          .update(tasks)
          .set({ listId: targetListId, position: nextPos, updatedAt: now })
          .where(eq(tasks.id, taskId)),
        syncChildren,
      ]);
    }

    await publishChange(c, access.task.boardId, "tasks");
    return c.json({
      taskId,
      listId: targetListId,
      position: finalPosition,
      rebalanced,
    });
  });
