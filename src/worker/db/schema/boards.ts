import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { workspaces } from "./users";

export const boards = sqliteTable("boards", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull().default("#3b82f6"),
  viewDefault: text("view_default", { enum: ["board", "list", "calendar"] })
    .notNull()
    .default("board"),
  isFavorite: integer("is_favorite", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const lists = sqliteTable("lists", {
  id: text("id").primaryKey(),
  boardId: text("board_id")
    .notNull()
    .references(() => boards.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  position: real("position").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});
