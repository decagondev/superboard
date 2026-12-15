import { Hono } from "hono";
import { logger } from "hono/logger";
import { createAuth } from "./lib/auth";
import { dbMiddleware } from "./middleware/db";
import { authMiddleware, requireAuth } from "./middleware/auth";
import { healthRoutes } from "./modules/health/health.routes";
import { configRoutes } from "./modules/config/config.routes";
import { adminRoutes } from "./modules/admin/admin.routes";
import { workspacesRoutes } from "./modules/workspaces/workspaces.routes";
import { boardsRoutes } from "./modules/boards/boards.routes";
import { labelsRoutes } from "./modules/labels/labels.routes";
import { listsRoutes } from "./modules/lists/lists.routes";
import { attachmentsRoutes } from "./modules/attachments/attachments.routes";
import { commentsRoutes } from "./modules/comments/comments.routes";
import { tasksRoutes } from "./modules/tasks/tasks.routes";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("/api/*", logger(), dbMiddleware, authMiddleware);

app.on(["GET", "POST"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env, c.get("db"));
  return auth.handler(c.req.raw);
});

// Chain routes to preserve full end-to-end Hono RPC type inference
const apiRoutes = app
  .basePath("/api")
  .route("/health", healthRoutes)
  .route("/config", configRoutes)
  .route("/admin", adminRoutes)
  .get("/me", requireAuth, (c) => {
    return c.json({ user: c.get("user")! });
  })
  .route("/workspaces", workspacesRoutes)
  .route("/boards", boardsRoutes)
  .route("/lists", listsRoutes)
  .route("/labels", labelsRoutes)
  .route("/tasks", tasksRoutes)
  .route("/tasks", commentsRoutes)
  .route("/tasks", attachmentsRoutes);

export type AppType = typeof apiRoutes;
export default app;

export { BoardRoom } from "./realtime/board-room";
