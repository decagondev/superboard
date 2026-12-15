import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { boards, tasks, workspaceMembers } from "../../db/schema";
import { attachmentKeysForTasks, purgeObjects } from "../../lib/attachments";
import { publishChange } from "../../lib/realtime";
import {
  getBoardForMember,
  getWorkspaceMembership,
} from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import { createBoardSchema, updateBoardSchema } from "@shared/validators/board";
import type { AppEnv } from "../../types";

export const boardsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const workspaceId = c.req.query("workspaceId");

    if (workspaceId) {
      const membership = await getWorkspaceMembership(db, workspaceId, userId);
      if (!membership) {
        return c.json({ error: "Forbidden" }, 403);
      }
      const rows = await db
        .select()
        .from(boards)
        .where(eq(boards.workspaceId, workspaceId))
        .orderBy(desc(boards.isFavorite), asc(boards.createdAt), sql`${boards}.rowid`);
      return c.json({ boards: rows });
    }

    const memberships = await db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId));

    const wsIds = memberships.map((m) => m.workspaceId);
    if (wsIds.length === 0) {
      return c.json({ boards: [] });
    }

    const rows = await db
      .select()
      .from(boards)
      .where(inArray(boards.workspaceId, wsIds))
      .orderBy(desc(boards.isFavorite), asc(boards.createdAt), sql`${boards}.rowid`);
    return c.json({ boards: rows });
  })
  .post("/", zValidator("json", createBoardSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const body = c.req.valid("json");

    const membership = await getWorkspaceMembership(db, body.workspaceId, userId);
    if (!membership) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const newBoard = {
      id: nanoid(),
      workspaceId: body.workspaceId,
      name: body.name,
      color: body.color,
      viewDefault: "board" as const,
      isFavorite: false,
      createdAt: new Date(),
    };
    await db.insert(boards).values(newBoard);
    return c.json({ board: newBoard }, 201);
  })
  // Real-time sync (S23). Authenticated + authorised here, then handed to the board's room.
  .get("/:boardId/ws", async (c) => {
    if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
      return c.json({ error: "Expected a WebSocket upgrade" }, 426);
    }

    // Browsers always send Origin on a WebSocket handshake; refuse cross-site pages (CSWSH),
    // because the session cookie would otherwise authenticate a hostile site's connection.
    const origin = c.req.header("Origin");
    if (origin) {
      let sameOrigin = false;
      try {
        sameOrigin = new URL(origin).host === new URL(c.req.url).host;
      } catch {
        /* malformed Origin -> refuse */
      }
      if (!sameOrigin) {
        return c.json({ error: "Forbidden origin" }, 403);
      }
    }

    const db = c.get("db");
    const userId = c.get("userId")!;
    const boardId = c.req.param("boardId");
    const access = await getBoardForMember(db, boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const ns = c.env.BOARD_ROOM;
    if (!ns) {
      return c.json({ error: "Real-time sync is not available" }, 503);
    }
    // The room trusts this header only because rooms are reachable solely through this Worker.
    const headers = new Headers(c.req.raw.headers);
    headers.set("X-Gravity-User", userId);
    return ns.get(ns.idFromName(boardId)).fetch(new Request(c.req.url, { method: "GET", headers }) as never) as unknown as Response;
  })
  .get("/:boardId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const result = await getBoardForMember(db, c.req.param("boardId"), userId);
    if (result.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (result.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }
    return c.json({ board: result.board });
  })
  .patch("/:boardId", zValidator("json", updateBoardSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const boardId = c.req.param("boardId");
    const body = c.req.valid("json");

    const result = await getBoardForMember(db, boardId, userId);
    if (result.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (result.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    await db.update(boards).set(body).where(eq(boards.id, boardId));
    const [board] = await db
      .select()
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);
    await publishChange(c, boardId, "boards", { workspaceId: result.board.workspaceId });
    return c.json({ board });
  })
  .delete("/:boardId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const boardId = c.req.param("boardId");

    const result = await getBoardForMember(db, boardId, userId);
    if (result.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (result.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }
    if (result.membership.role !== "admin") {
      return c.json({ error: "Admin role required" }, 403);
    }

    // Tasks cascade with the board in SQL, but their R2 objects do not.
    const objectKeys = await attachmentKeysForTasks(db, eq(tasks.boardId, boardId));
    await db.delete(boards).where(eq(boards.id, boardId));
    await purgeObjects(c.env.ATTACHMENTS, objectKeys);
    await publishChange(c, boardId, "boards", { workspaceId: result.board.workspaceId });
    return c.json({ deletedBoardId: boardId });
  });
