import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { publishEvents } from "../../lib/realtime";
import { nanoid } from "nanoid";
import {
  boards,
  tasks,
  users,
  workspaceInvites,
  workspaceMembers,
  workspaces,
} from "../../db/schema";
import {
  getWorkspaceMembership,
  requireWorkspaceAdmin,
} from "../../lib/permissions";
import { requireAuth } from "../../middleware/auth";
import {
  createInviteSchema,
  createWorkspaceSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
} from "@shared/validators/workspace";
import type { AppEnv } from "../../types";

const INVITE_TTL_MS = 1000 * 60 * 60 * 24 * 7;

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
      .orderBy(asc(workspaces.createdAt), sql`${workspaces}.rowid`);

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
  .get("/invites/pending", async (c) => {
    const db = c.get("db");
    const user = c.get("user")!;
    const email = user.email.trim().toLowerCase();

    const rows = await db
      .select({
        id: workspaceInvites.id,
        workspaceId: workspaceInvites.workspaceId,
        workspaceName: workspaces.name,
        email: workspaceInvites.email,
        role: workspaceInvites.role,
        token: workspaceInvites.token,
        expiresAt: workspaceInvites.expiresAt,
      })
      .from(workspaceInvites)
      .innerJoin(workspaces, eq(workspaces.id, workspaceInvites.workspaceId))
      .where(
        and(
          eq(workspaceInvites.email, email),
          isNull(workspaceInvites.acceptedAt),
          gt(workspaceInvites.expiresAt, new Date())
        )
      )
      .orderBy(desc(workspaceInvites.createdAt), sql`${workspaceInvites}.rowid desc`);

    return c.json({ invites: rows });
  })
  .post("/invites/:token/accept", async (c) => {
    const db = c.get("db");
    const user = c.get("user")!;
    const token = c.req.param("token");

    const [invite] = await db
      .select()
      .from(workspaceInvites)
      .where(eq(workspaceInvites.token, token))
      .limit(1);

    if (!invite) {
      return c.json({ error: "Invite not found" }, 404);
    }
    if (invite.acceptedAt) {
      return c.json({ error: "Invite already accepted" }, 400);
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      return c.json({ error: "Invite expired" }, 400);
    }
    if (invite.email.toLowerCase() !== user.email.trim().toLowerCase()) {
      return c.json({ error: "Invite belongs to a different email" }, 403);
    }

    const existingMembership = await getWorkspaceMembership(
      db,
      invite.workspaceId,
      user.id
    );
    const now = new Date();
    if (existingMembership) {
      await db
        .update(workspaceInvites)
        .set({ acceptedAt: now })
        .where(eq(workspaceInvites.id, invite.id));
    } else {
      await db.batch([
        db.insert(workspaceMembers).values({
          workspaceId: invite.workspaceId,
          userId: user.id,
          role: invite.role,
          joinedAt: now,
        }),
        db
          .update(workspaceInvites)
          .set({ acceptedAt: now })
          .where(eq(workspaceInvites.id, invite.id)),
      ]);
    }

    return c.json({
      workspaceId: invite.workspaceId,
      role: invite.role,
    });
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
  })
  .patch(
    "/:workspaceId",
    zValidator("json", updateWorkspaceSchema),
    async (c) => {
      const db = c.get("db");
      const userId = c.get("userId")!;
      const workspaceId = c.req.param("workspaceId");
      const body = c.req.valid("json");

      const authz = await requireWorkspaceAdmin(db, workspaceId, userId);
      if (authz.status === "forbidden") {
        return c.json({ error: "Forbidden" }, 403);
      }
      if (authz.status === "not_admin") {
        return c.json({ error: "Admin role required" }, 403);
      }

      await db
        .update(workspaces)
        .set({ name: body.name })
        .where(eq(workspaces.id, workspaceId));

      const [updated] = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      return c.json({
        workspace: {
          ...updated,
          role: authz.membership.role,
        },
      });
    }
  )
  .get("/:workspaceId/members", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const workspaceId = c.req.param("workspaceId");

    const membership = await getWorkspaceMembership(db, workspaceId, userId);
    if (!membership) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const [ws] = await db
      .select({ ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    const members = await db
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.joinedAt,
        name: users.name,
        email: users.email,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(asc(workspaceMembers.joinedAt), sql`${workspaceMembers}.rowid`);

    const invites =
      membership.role === "admin"
        ? await db
            .select({
              id: workspaceInvites.id,
              email: workspaceInvites.email,
              role: workspaceInvites.role,
              token: workspaceInvites.token,
              expiresAt: workspaceInvites.expiresAt,
              createdAt: workspaceInvites.createdAt,
            })
            .from(workspaceInvites)
            .where(
              and(
                eq(workspaceInvites.workspaceId, workspaceId),
                isNull(workspaceInvites.acceptedAt)
              )
            )
            .orderBy(desc(workspaceInvites.createdAt), sql`${workspaceInvites}.rowid desc`)
        : [];

    return c.json({
      ownerId: ws?.ownerId ?? null,
      members,
      invites,
    });
  })
  .post(
    "/:workspaceId/invites",
    zValidator("json", createInviteSchema),
    async (c) => {
      const db = c.get("db");
      const userId = c.get("userId")!;
      const workspaceId = c.req.param("workspaceId");
      const body = c.req.valid("json");

      const authz = await requireWorkspaceAdmin(db, workspaceId, userId);
      if (authz.status !== "ok") {
        return c.json({ error: "Admin role required" }, 403);
      }

      const now = new Date();
      const invite = {
        id: nanoid(),
        workspaceId,
        email: body.email.trim().toLowerCase(),
        role: body.role,
        token: nanoid(24),
        invitedByUserId: userId,
        expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
        acceptedAt: null,
        createdAt: now,
      };
      await db.insert(workspaceInvites).values(invite);
      return c.json({ invite }, 201);
    }
  )
  .patch(
    "/:workspaceId/members/:memberUserId",
    zValidator("json", updateMemberRoleSchema),
    async (c) => {
      const db = c.get("db");
      const userId = c.get("userId")!;
      const workspaceId = c.req.param("workspaceId");
      const memberUserId = c.req.param("memberUserId");
      const body = c.req.valid("json");

      const authz = await requireWorkspaceAdmin(db, workspaceId, userId);
      if (authz.status !== "ok") {
        return c.json({ error: "Admin role required" }, 403);
      }

      const [ws] = await db
        .select({ ownerId: workspaces.ownerId })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      if (ws?.ownerId === memberUserId && body.role !== "admin") {
        return c.json({ error: "Cannot demote workspace owner" }, 400);
      }

      const target = await getWorkspaceMembership(db, workspaceId, memberUserId);
      if (!target) {
        return c.json({ error: "Member not found" }, 404);
      }

      await db
        .update(workspaceMembers)
        .set({ role: body.role })
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, memberUserId)
          )
        );

      return c.json({ userId: memberUserId, role: body.role });
    }
  )
  .delete("/:workspaceId/members/:memberUserId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const workspaceId = c.req.param("workspaceId");
    const memberUserId = c.req.param("memberUserId");

    const authz = await requireWorkspaceAdmin(db, workspaceId, userId);
    if (authz.status !== "ok") {
      return c.json({ error: "Admin role required" }, 403);
    }

    const [ws] = await db
      .select({ ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (ws?.ownerId === memberUserId) {
      return c.json({ error: "Cannot remove workspace owner" }, 400);
    }

    const target = await getWorkspaceMembership(db, workspaceId, memberUserId);
    if (!target) {
      return c.json({ error: "Member not found" }, 404);
    }

    // S16: a removed member must not stay assigned to tasks in this workspace.
    await db.batch([
      db
        .update(tasks)
        .set({ assigneeId: null, updatedAt: new Date() })
        .where(
          and(
            eq(tasks.assigneeId, memberUserId),
            inArray(
              tasks.boardId,
              db
                .select({ id: boards.id })
                .from(boards)
                .where(eq(boards.workspaceId, workspaceId))
            )
          )
        ),
      db
        .delete(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, memberUserId)
          )
        ),
    ]);

    // Close this user's open board sockets so they stop receiving events for the workspace.
    const workspaceBoards = await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.workspaceId, workspaceId));
    for (const b of workspaceBoards) {
      await publishEvents(c, b.id, [{ v: 1, type: "kick", userId: memberUserId }]);
    }

    return c.json({ removedUserId: memberUserId });
  });
