import { sqliteTable, text, integer, real, primaryKey, blob } from "drizzle-orm/sqlite-core";
import { boards, lists } from "./boards";
import { users } from "./users";

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  boardId: text("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  listId: text("list_id")
    .notNull()
    .references(() => lists.id, { onDelete: "cascade" }),
  parentTaskId: text("parent_task_id"), // Self-reference for subtasks (Wave 2: S14)
  title: text("title").notNull(),
  description: text("description"),
  assigneeId: text("assignee_id").references(() => users.id, {
    onDelete: "set null",
  }),
  priority: text("priority", { enum: ["low", "medium", "high", "urgent"] })
    .notNull()
    .default("medium"),
  dueDate: integer("due_date", { mode: "timestamp" }),
  position: real("position").notNull(),
  isCompleted: integer("is_completed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const labels = sqliteTable("labels", {
  id: text("id").primaryKey(),
  boardId: text("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull(),
});

export const taskLabels = sqliteTable(
  "task_labels",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    labelId: text("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.labelId] })]
);

export const comments = sqliteTable("comments", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  authorId: text("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const attachments = sqliteTable("attachments", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  uploaderId: text("uploader_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Sanitised display name; never used to build the storage key. */
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  /** Storage key: attachments/<workspaceId>/<taskId>/<attachmentId>. Used by both backends (column name is historical). */
  r2Key: text("r2_key").notNull().unique(),
  /** Which backend holds the bytes, so switching the configured backend never strands existing files. */
  storage: text("storage", { enum: ["r2", "d1"] }).notNull().default("r2"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/**
 * File bytes for attachments stored in D1: one row per chunk (D1 limits a row to about 2 MB), keyed
 * by the attachment's storage key. There is deliberately no foreign key: deleting tasks, lists and
 * boards purges these through the same key-collecting path as R2, so both backends behave alike.
 */
export const attachmentBlobs = sqliteTable(
  "attachment_blobs",
  {
    key: text("key").notNull(),
    idx: integer("idx").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.key, table.idx] })]
);
