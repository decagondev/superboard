import { Hono } from "hono";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { attachments, users } from "../../db/schema";
import { getTaskForMember } from "../../lib/permissions";
import { publishChange } from "../../lib/realtime";
import { requireAuth } from "../../middleware/auth";
import {
  MAX_ATTACHMENTS_PER_TASK,
  MAX_ATTACHMENT_BYTES,
  checkAttachment,
  contentMatchesType,
  isImageType,
  normalizeMime,
  sanitizeFileName,
} from "@shared/validators/attachment";
import type { AppEnv } from "../../types";

/** Multipart framing overhead allowed on top of the file itself when pre-checking Content-Length. */
const MULTIPART_OVERHEAD = 64 * 1024;

function contentDisposition(kind: "inline" | "attachment", fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** Mounted under `/api/tasks`, so paths are `/api/tasks/:taskId/attachments[...]`. */
export const attachmentsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/:taskId/attachments", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const rows = await db
      .select({
        id: attachments.id,
        taskId: attachments.taskId,
        fileName: attachments.fileName,
        contentType: attachments.contentType,
        size: attachments.size,
        createdAt: attachments.createdAt,
        uploaderId: attachments.uploaderId,
        uploaderName: users.name,
      })
      .from(attachments)
      .innerJoin(users, eq(users.id, attachments.uploaderId))
      .where(eq(attachments.taskId, taskId))
      // one-second timestamps tie often, so fall back to insertion order (never the random id)
      .orderBy(asc(attachments.createdAt), sql`${attachments}.rowid`);
    return c.json({ attachments: rows });
  })
  .post("/:taskId/attachments", async (c) => {
    const db = c.get("db");
    const user = c.get("user")!;
    const taskId = c.req.param("taskId");

    const access = await getTaskForMember(db, taskId, user.id);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const bucket = c.env.ATTACHMENTS;
    if (!bucket) {
      return c.json({ error: "File storage is not configured" }, 503);
    }

    // Reject oversized bodies before buffering them.
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > MAX_ATTACHMENT_BYTES + MULTIPART_OVERHEAD) {
      return c.json({ error: "File is too large" }, 413);
    }

    const form = await c.req.parseBody().catch(() => null);
    const file = form?.["file"];
    if (!(file instanceof File)) {
      return c.json({ error: 'A "file" field is required' }, 400);
    }

    const type = normalizeMime(file.type);
    const check = checkAttachment({ size: file.size, type });
    if (!check.ok) {
      const status = check.reason === "too_large" ? 413 : check.reason === "type_not_allowed" ? 415 : 400;
      return c.json({ error: check.message }, status);
    }

    const [{ n }] = await db
      .select({ n: count() })
      .from(attachments)
      .where(eq(attachments.taskId, taskId));
    if (n >= MAX_ATTACHMENTS_PER_TASK) {
      return c.json({ error: `A task can have at most ${MAX_ATTACHMENTS_PER_TASK} attachments` }, 409);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!contentMatchesType(type, bytes)) {
      return c.json({ error: "File content does not match its declared type" }, 415);
    }

    const id = nanoid();
    const fileName = sanitizeFileName(file.name);
    // Never derive the key from user input: only ids scope the object to workspace and task.
    const r2Key = `attachments/${access.board.workspaceId}/${taskId}/${id}`;

    try {
      await bucket.put(r2Key, bytes, {
        httpMetadata: { contentType: type },
        customMetadata: { taskId, uploaderId: user.id },
      });
    } catch (err) {
      console.error("R2 put failed", err);
      return c.json({ error: "Could not store the file. Please try again." }, 502);
    }

    const createdAt = new Date();
    try {
      await db.insert(attachments).values({
        id,
        taskId,
        uploaderId: user.id,
        fileName,
        contentType: type,
        size: bytes.byteLength,
        r2Key,
        createdAt,
      });
    } catch (err) {
      // Compensate so a failed insert never leaves an unreachable object behind.
      await bucket.delete(r2Key).catch(() => undefined);
      throw err;
    }

    await publishChange(c, access.task.boardId, "attachments", { taskId });
    return c.json(
      {
        attachment: {
          id,
          taskId,
          fileName,
          contentType: type,
          size: bytes.byteLength,
          createdAt,
          uploaderId: user.id,
          uploaderName: user.name,
        },
      },
      201
    );
  })
  .get("/:taskId/attachments/:attachmentId/download", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const attachmentId = c.req.param("attachmentId");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    // Scope by task so an attachment id from another task/workspace cannot be fetched via this URL.
    const [row] = await db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, taskId)))
      .limit(1);
    if (!row) {
      return c.json({ error: "Attachment not found" }, 404);
    }

    const bucket = c.env.ATTACHMENTS;
    if (!bucket) {
      return c.json({ error: "File storage is not configured" }, 503);
    }
    const object = await bucket.get(row.r2Key);
    if (!object) {
      return c.json({ error: "File is missing from storage" }, 404);
    }

    // Only verified image types may render inline (previews); everything else downloads.
    const inline = c.req.query("disposition") === "inline" && isImageType(row.contentType);
    return new Response(object.body as unknown as ReadableStream, {
      headers: {
        "Content-Type": row.contentType,
        "Content-Length": String(row.size),
        "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", row.fileName),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=0, must-revalidate",
      },
    });
  })
  .delete("/:taskId/attachments/:attachmentId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId")!;
    const taskId = c.req.param("taskId");
    const attachmentId = c.req.param("attachmentId");

    const access = await getTaskForMember(db, taskId, userId);
    if (access.status === "not_found") {
      return c.json({ error: "Task not found" }, 404);
    }
    if (access.status !== "ok") {
      return c.json({ error: "Forbidden" }, 403);
    }

    const [row] = await db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, attachmentId), eq(attachments.taskId, taskId)))
      .limit(1);
    if (!row) {
      return c.json({ error: "Attachment not found" }, 404);
    }
    if (row.uploaderId !== userId && access.membership.role !== "admin") {
      return c.json({ error: "Only the uploader or a workspace admin can delete this file" }, 403);
    }

    // Row first: a leftover object is harmless, a row pointing at nothing is not.
    await db.delete(attachments).where(eq(attachments.id, attachmentId));
    await c.env.ATTACHMENTS?.delete(row.r2Key).catch((err: unknown) => {
      console.error("R2 delete failed; object orphaned", { key: row.r2Key, err });
    });
    await publishChange(c, access.task.boardId, "attachments", { taskId });
    return c.json({ deletedAttachmentId: attachmentId });
  });
