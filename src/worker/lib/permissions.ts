import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";

export async function getWorkspaceMembership(
  db: DrizzleD1Database<typeof schema>,
  workspaceId: string,
  userId: string
) {
  const [membership] = await db
    .select()
    .from(schema.workspaceMembers)
    .where(
      and(
        eq(schema.workspaceMembers.workspaceId, workspaceId),
        eq(schema.workspaceMembers.userId, userId)
      )
    )
    .limit(1);
  return membership ?? null;
}

export async function requireWorkspaceAdmin(
  db: DrizzleD1Database<typeof schema>,
  workspaceId: string,
  userId: string
) {
  const membership = await getWorkspaceMembership(db, workspaceId, userId);
  if (!membership) {
    return { status: "forbidden" as const };
  }
  if (membership.role !== "admin") {
    return { status: "not_admin" as const };
  }
  return { status: "ok" as const, membership };
}

export async function getBoardForMember(
  db: DrizzleD1Database<typeof schema>,
  boardId: string,
  userId: string
) {
  const [board] = await db
    .select()
    .from(schema.boards)
    .where(eq(schema.boards.id, boardId))
    .limit(1);

  if (!board) {
    return { status: "not_found" as const };
  }

  const membership = await getWorkspaceMembership(db, board.workspaceId, userId);
  if (!membership) {
    return { status: "forbidden" as const };
  }

  return { status: "ok" as const, board, membership };
}
