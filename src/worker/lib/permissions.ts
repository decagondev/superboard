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

export async function getListForMember(
  db: DrizzleD1Database<typeof schema>,
  listId: string,
  userId: string
) {
  const [list] = await db
    .select()
    .from(schema.lists)
    .where(eq(schema.lists.id, listId))
    .limit(1);

  if (!list) {
    return { status: "not_found" as const };
  }

  const access = await getBoardForMember(db, list.boardId, userId);
  if (access.status !== "ok") {
    return { status: access.status === "not_found" ? ("not_found" as const) : ("forbidden" as const) };
  }

  return { status: "ok" as const, list, board: access.board, membership: access.membership };
}

export async function getTaskForMember(
  db: DrizzleD1Database<typeof schema>,
  taskId: string,
  userId: string
) {
  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(eq(schema.tasks.id, taskId))
    .limit(1);

  if (!task) {
    return { status: "not_found" as const };
  }

  const access = await getBoardForMember(db, task.boardId, userId);
  if (access.status !== "ok") {
    return { status: access.status === "not_found" ? ("not_found" as const) : ("forbidden" as const) };
  }

  return { status: "ok" as const, task, board: access.board, membership: access.membership };
}

export async function getLabelForMember(
  db: DrizzleD1Database<typeof schema>,
  labelId: string,
  userId: string
) {
  const [label] = await db
    .select()
    .from(schema.labels)
    .where(eq(schema.labels.id, labelId))
    .limit(1);

  if (!label) {
    return { status: "not_found" as const };
  }

  const access = await getBoardForMember(db, label.boardId, userId);
  if (access.status !== "ok") {
    return { status: access.status === "not_found" ? ("not_found" as const) : ("forbidden" as const) };
  }

  return { status: "ok" as const, label, board: access.board, membership: access.membership };
}
