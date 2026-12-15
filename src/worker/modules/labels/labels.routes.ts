import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { labels } from "../../db/schema";
import { getBoardForMember, getLabelForMember } from "../../lib/permissions";
import { publishChange } from "../../lib/realtime";
import { requireAuth } from "../../middleware/auth";
import { createLabelSchema, updateLabelSchema } from "@shared/validators/label";
import type { AppEnv } from "../../types";

export const labelsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const boardId = c.req.query("boardId");
    if (!boardId) {
      return c.json({ error: "boardId query parameter is required" }, 400);
    }

    const access = await getBoardForMember(db, boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const rows = await db
      .select()
      .from(labels)
      .where(eq(labels.boardId, boardId))
      .orderBy(asc(labels.name), asc(labels.id));
    return c.json({ labels: rows });
  })
  .post("/", zValidator("json", createLabelSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const body = c.req.valid("json");

    const access = await getBoardForMember(db, body.boardId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Board not found" }, 404);
    }
    if (access.status === "forbidden") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const [dupe] = await db
      .select({ id: labels.id })
      .from(labels)
      .where(
        and(eq(labels.boardId, body.boardId), sql`lower(${labels.name}) = lower(${body.name})`)
      )
      .limit(1);
    if (dupe) {
      return c.json({ error: "A label with that name already exists on this board" }, 409);
    }

    const label = { id: nanoid(), boardId: body.boardId, name: body.name, color: body.color };
    await db.insert(labels).values(label);
    await publishChange(c, body.boardId, "labels");
    return c.json({ label }, 201);
  })
  .patch("/:labelId", zValidator("json", updateLabelSchema), async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const labelId = c.req.param("labelId");
    const body = c.req.valid("json");

    const access = await getLabelForMember(db, labelId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Label not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    if (body.name) {
      const [dupe] = await db
        .select({ id: labels.id })
        .from(labels)
        .where(
          and(
            eq(labels.boardId, access.label.boardId),
            ne(labels.id, labelId),
            sql`lower(${labels.name}) = lower(${body.name})`
          )
        )
        .limit(1);
      if (dupe) {
        return c.json({ error: "A label with that name already exists on this board" }, 409);
      }
    }

    await db.update(labels).set(body).where(eq(labels.id, labelId));
    const [label] = await db.select().from(labels).where(eq(labels.id, labelId)).limit(1);
    await publishChange(c, access.label.boardId, "labels");
    return c.json({ label });
  })
  .delete("/:labelId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const labelId = c.req.param("labelId");

    const access = await getLabelForMember(db, labelId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Label not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // task_labels rows go with it via ON DELETE CASCADE.
    await db.delete(labels).where(eq(labels.id, labelId));
    await publishChange(c, access.label.boardId, ["labels", "tasks"]);
    return c.json({ deletedLabelId: labelId });
  });
