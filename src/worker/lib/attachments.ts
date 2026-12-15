import type { R2Bucket } from "@cloudflare/workers-types";
import { eq, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";

/**
 * R2 objects are not covered by SQL `ON DELETE CASCADE`, so every code path that deletes tasks
 * (a task, its list, its board) must collect the affected object keys first and purge them
 * after the rows are gone. `cond` selects the tasks being deleted.
 */
export async function attachmentKeysForTasks(
  db: DrizzleD1Database<typeof schema>,
  cond: SQL | undefined
): Promise<string[]> {
  const rows = await db
    .select({ key: schema.attachments.r2Key })
    .from(schema.attachments)
    .innerJoin(schema.tasks, eq(schema.tasks.id, schema.attachments.taskId))
    .where(cond);
  return rows.map((r) => r.key);
}

/** Best-effort bulk delete (R2 accepts up to 1000 keys per call). A failure leaves orphans, never breaks the request. */
export async function purgeObjects(bucket: R2Bucket | undefined, keys: string[]): Promise<void> {
  if (!bucket || keys.length === 0) return;
  for (let i = 0; i < keys.length; i += 1000) {
    try {
      await bucket.delete(keys.slice(i, i + 1000));
    } catch (err) {
      console.error("R2 purge failed; objects orphaned", { count: keys.length - i, err });
    }
  }
}
