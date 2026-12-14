import { Hono } from "hono";
import { logger } from "hono/logger";
import { dbMiddleware } from "./middleware/db";
import { authMiddleware } from "./middleware/auth";
import { healthRoutes } from "./modules/health/health.routes";
import { boardsRoutes } from "./modules/boards/boards.routes";
import { tasksRoutes } from "./modules/tasks/tasks.routes";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("/api/*", logger(), dbMiddleware, authMiddleware);

// Chain routes to preserve full end-to-end Hono RPC type inference
const apiRoutes = app
  .basePath("/api")
  .route("/health", healthRoutes)
  .route("/boards", boardsRoutes)
  .route("/tasks", tasksRoutes);

export type AppType = typeof apiRoutes;
export default app;
