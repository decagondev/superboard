import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import {
  boards,
  comments,
  labels,
  lists,
  taskLabels,
  tasks,
  users,
  workspaceMembers,
  workspaces,
} from "./index";
import { createMigratedTestDb } from "../../test-utils/migrations";

describe("Core Drizzle Schema & Migration Pipeline (S02)", () => {
  it("applies generated SQLite migrations cleanly and creates all core tables", () => {
    const { d1 } = createMigratedTestDb();
    try {
      const rows = d1.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all() as Array<{ name: string }>;
      const names = rows.map((r) => r.name);

      expect(names).toEqual(
        expect.arrayContaining([
          "users",
          "sessions",
          "accounts",
          "verifications",
          "workspaces",
          "workspace_members",
          "boards",
          "lists",
          "tasks",
          "labels",
          "task_labels",
          "comments",
        ])
      );
    } finally {
      d1.close();
    }
  });

  it("enforces relational integrity, unique email, and cascade deletes (RISK-02)", async () => {
    const { d1, db } = createMigratedTestDb();
    try {
      const now = new Date();
      await db.insert(users).values([
        {
          id: "u1",
          name: "Alice",
          email: "alice@example.com",
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "u2",
          name: "Bob",
          email: "bob@example.com",
          createdAt: now,
          updatedAt: now,
        },
      ]);

      await expect(
        db.insert(users).values({
          id: "u3",
          name: "Duplicate",
          email: "alice@example.com",
          createdAt: now,
          updatedAt: now,
        })
      ).rejects.toThrow();

      await db.insert(workspaces).values({
        id: "ws1",
        name: "Acme",
        ownerId: "u1",
        createdAt: now,
      });
      await db.insert(workspaceMembers).values({
        workspaceId: "ws1",
        userId: "u1",
        role: "admin",
        joinedAt: now,
      });
      await db.insert(boards).values({
        id: "b1",
        workspaceId: "ws1",
        name: "Product",
        createdAt: now,
      });
      await db.insert(lists).values({
        id: "l1",
        boardId: "b1",
        title: "Todo",
        position: 1024,
        createdAt: now,
      });
      await db.insert(tasks).values({
        id: "t1",
        boardId: "b1",
        listId: "l1",
        title: "Ship S02",
        assigneeId: "u2",
        position: 1024,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(labels).values({
        id: "lab1",
        boardId: "b1",
        name: "Foundation",
        color: "#1d76db",
      });
      await db.insert(taskLabels).values({ taskId: "t1", labelId: "lab1" });
      await db.insert(comments).values({
        id: "c1",
        taskId: "t1",
        authorId: "u1",
        body: "Looks good",
        createdAt: now,
      });

      // Deleting assignee sets assigneeId to null instead of deleting the task
      await db.delete(users).where(eq(users.id, "u2"));
      const [taskAfterUserDelete] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, "t1"));
      expect(taskAfterUserDelete.assigneeId).toBeNull();

      // Deleting board cascades to lists, tasks, labels, task_labels, and comments
      await db.delete(boards).where(eq(boards.id, "b1"));
      expect(await db.select().from(lists)).toHaveLength(0);
      expect(await db.select().from(tasks)).toHaveLength(0);
      expect(await db.select().from(labels)).toHaveLength(0);
      expect(await db.select().from(taskLabels)).toHaveLength(0);
      expect(await db.select().from(comments)).toHaveLength(0);
    } finally {
      d1.close();
    }
  });
});
