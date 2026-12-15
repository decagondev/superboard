import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { workspaceMembers, workspaces } from "../../db/schema";
import { getWorkspaceMembership } from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import { createWorkspaceSchema } from "@shared/validators/workspace";
import type { AppEnv } from "../../types";

export const workspacesRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;

    const rows = await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        ownerId: workspaces.ownerId,
        createdAt: workspaces.createdAt,
        role: workspaceMembers.role,
      })
      .from(workspaces)
      .innerJoin(
        workspaceMembers,
        eq(workspaceMembers.workspaceId, workspaces.id)
      )
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(asc(workspaces.createdAt));

    return c.json({ workspaces: rows });
  })
  .post("/", zValidator("json", createWorkspaceSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const body = c.req.valid("json");
    const now = new Date();
    const id = nanoid();

    await db.batch([
      db.insert(workspaces).values({
        id,
        name: body.name,
        ownerId: userId,
        createdAt: now,
      }),
      db.insert(workspaceMembers).values({
        workspaceId: id,
        userId,
        role: "admin",
        joinedAt: now,
      }),
    ]);

    return c.json(
      {
        workspace: {
          id,
          name: body.name,
          ownerId: userId,
          createdAt: now,
          role: "admin" as const,
        },
      },
      201
    );
  })
  .get("/:workspaceId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const workspaceId = c.req.param("workspaceId");

    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (!ws) {
      return c.json({ error: "Workspace not found" }, 404);
    }

    const membership = await getWorkspaceMembership(db, workspaceId, userId);
    if (!membership) {
      return c.json({ error: "Forbidden" }, 403);
    }

    return c.json({
      workspace: {
        ...ws,
        role: membership.role,
      },
    });
  });
