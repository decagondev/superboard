import { eq, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { getStoreByKind, type StorageKind } from "./attachment-store";
import type { Bindings } from "../types";

export type StoredFile = { key: string; storage: StorageKind };

/**
 * File bytes are not covered by SQL `ON DELETE CASCADE` (R2 is a separate service, and D1 chunks have
 * no foreign key by design), so every code path that deletes tasks (a task, its list, its board)
 * must collect the affected storage keys first and purge them after the rows are gone. `cond`
 * selects the tasks being deleted.
 */
export async function attachmentKeysForTasks(
  db: DrizzleD1Database<typeof schema>,
  cond: SQL | undefined
): Promise<StoredFile[]> {
  const rows = await db
    .select({ key: schema.attachments.r2Key, storage: schema.attachments.storage })
    .from(schema.attachments)
    .innerJoin(schema.tasks, eq(schema.tasks.id, schema.attachments.taskId))
    .where(cond);
  return rows;
}

/** Best-effort purge, grouped by the backend that holds each file. A failure leaves orphans, never breaks the request. */
export async function purgeObjects(env: Bindings, files: StoredFile[]): Promise<void> {
  if (files.length === 0) return;
  for (const kind of ["r2", "d1"] as const) {
    const keys = files.filter((f) => f.storage === kind).map((f) => f.key);
    if (keys.length === 0) continue;
    const store = getStoreByKind(env, kind);
    if (!store) {
      console.error("Storage backend unavailable; files orphaned", { kind, count: keys.length });
      continue;
    }
    try {
      await store.deleteMany(keys);
    } catch (err) {
      console.error("Attachment purge failed; files orphaned", { kind, count: keys.length, err });
    }
  }
}
