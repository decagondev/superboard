import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import { lists, tasks } from "../../db/schema";
import { attachmentKeysForTasks, purgeObjects } from "../../lib/attachments";
import { publishChange } from "../../lib/realtime";
import { getBoardForMember, getListForMember } from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import { getPositionBetween, needsRebalance } from "@shared/utils/fractional-index";
import { planRebalance } from "@shared/utils/rebalance";
import { createListSchema, moveListSchema, updateListSchema } from "@shared/validators/list";
import type { AppEnv } from "../../types";

export const listsRoutes = new Hono<AppEnv>()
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
      .from(lists)
      .where(eq(lists.boardId, boardId))
      .orderBy(asc(lists.position), asc(lists.id));
    return c.json({ lists: rows });
  })
  .post("/", zValidator("json", createListSchema), async (c) => {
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

    let position = body.position;
    if (position === undefined) {
      const [last] = await db
        .select({ position: lists.position })
        .from(lists)
        .where(eq(lists.boardId, body.boardId))
        .orderBy(desc(lists.position))
        .limit(1);
      position = getPositionBetween(last?.position ?? null, null);
    }

    const list = {
      id: nanoid(),
      boardId: body.boardId,
      title: body.title,
      position,
      createdAt: new Date(),
    };
    await db.insert(lists).values(list);
    await publishChange(c, body.boardId, "lists");
    return c.json({ list }, 201);
  })
  .patch("/:listId", zValidator("json", updateListSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const listId = c.req.param("listId");
    const body = c.req.valid("json");

    const access = await getListForMember(db, listId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "List not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    await db.update(lists).set(body).where(eq(lists.id, listId));
    const [list] = await db.select().from(lists).where(eq(lists.id, listId)).limit(1);
    await publishChange(c, access.list.boardId, "lists");
    return c.json({ list });
  })
  .delete("/:listId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const listId = c.req.param("listId");

    const access = await getListForMember(db, listId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "List not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // Tasks cascade with the list in SQL, but their R2 objects do not.
    const objectKeys = await attachmentKeysForTasks(db, eq(tasks.listId, listId));
    await db.delete(lists).where(eq(lists.id, listId));
    await purgeObjects(c.env.ATTACHMENTS, objectKeys);
    await publishChange(c, access.list.boardId, ["lists", "tasks"]);
    return c.json({ deletedListId: listId });
  })
  .patch("/:listId/move", zValidator("json", moveListSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const listId = c.req.param("listId");
    const { prevPosition, nextPosition } = c.req.valid("json");

    const access = await getListForMember(db, listId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "List not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const position = getPositionBetween(prevPosition, nextPosition);
    const rebalanced = needsRebalance(position, prevPosition, nextPosition);
    let finalPosition = position;

    if (rebalanced) {
      // S12 / RISK-03: re-space every column on the board atomically, preserving order.
      const siblings = await db
        .select({ id: lists.id, position: lists.position })
        .from(lists)
        .where(and(eq(lists.boardId, access.list.boardId), ne(lists.id, listId)));
      const plan = planRebalance(siblings, listId, prevPosition);
      finalPosition = plan.find((p) => p.id === listId)!.position;
      const [first, ...rest] = plan.map((p) =>
        db.update(lists).set({ position: p.position }).where(eq(lists.id, p.id))
      );
      await db.batch([first, ...rest]);
    } else {
      await db.update(lists).set({ position }).where(eq(lists.id, listId));
    }
    await publishChange(c, access.list.boardId, "lists");
    return c.json({ listId, position: finalPosition, rebalanced });
  });
