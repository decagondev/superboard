import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { boards } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { createBoardSchema } from "@shared/validators/board";
import type { AppEnv } from "../../types";

export const boardsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const db = c.get("db");
    const workspaceId = c.req.query("workspaceId");
    const rows = workspaceId
      ? await db.select().from(boards).where(eq(boards.workspaceId, workspaceId))
      : await db.select().from(boards);
    return c.json({ boards: rows });
  })
  .post("/", zValidator("json", createBoardSchema), async (c) => {
    const db = c.get("db");
    const body = c.req.valid("json");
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
  });
