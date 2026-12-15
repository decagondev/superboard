import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { MAX_ATTACHMENT_BYTES } from "@shared/validators/attachment";
import type { Bindings } from "../types";

/**
 * Where attachment bytes live. Two backends, chosen at deploy time by `ATTACHMENT_STORAGE`:
 *  - `d1` (default): chunked BLOBs in the app's own database. Needs no extra service or payment method.
 *  - `r2`: a Cloudflare R2 bucket. Needs R2 enabled on the account (which requires a payment method).
 * Every attachment row records the backend that holds its bytes, so changing the setting never
 * strands files that were stored earlier.
 */
export type StorageKind = "d1" | "r2";

export type StoredMeta = { contentType: string; taskId: string; uploaderId: string };

export interface AttachmentStore {
  readonly kind: StorageKind;
  /** Largest file this backend will accept. */
  readonly maxBytes: number;
  put(key: string, bytes: Uint8Array, meta: StoredMeta): Promise<void>;
  /** The file's bytes as a stream, or null if it is not there. `expectedSize` lets a backend detect truncation. */
  get(key: string, expectedSize?: number): Promise<ReadableStream<Uint8Array> | null>;
  delete(key: string): Promise<void>;
  /** Best-effort bulk delete for the paths that remove whole tasks, lists or boards. */
  deleteMany(keys: string[]): Promise<void>;
}

/** D1 rows are limited to about 2 MB, so files are stored in pieces well under that. */
export const D1_CHUNK_BYTES = 1_000_000;
/** Default per-file cap for the D1 backend (kept small: a Worker on the free plan has little CPU time per request). */
export const D1_DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

export function selectStorageKind(env: Pick<Bindings, "ATTACHMENT_STORAGE">): StorageKind {
  return env.ATTACHMENT_STORAGE?.trim().toLowerCase() === "r2" ? "r2" : "d1";
}

/** The backend new uploads go to, or null if it is selected but not available (R2 without a bucket). */
export function getAttachmentStore(env: Bindings): AttachmentStore | null {
  return getStoreByKind(env, selectStorageKind(env));
}

/** The backend that holds an existing file. R2 is only reachable if its bucket is bound. */
export function getStoreByKind(env: Bindings, kind: StorageKind): AttachmentStore | null {
  if (kind === "r2") return env.ATTACHMENTS ? r2Store(env.ATTACHMENTS) : null;
  return d1Store(env.DB, parseMaxBytes(env.ATTACHMENT_MAX_BYTES, D1_DEFAULT_MAX_BYTES));
}

function parseMaxBytes(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_ATTACHMENT_BYTES) : fallback;
}

export function r2Store(bucket: R2Bucket): AttachmentStore {
  return {
    kind: "r2",
    maxBytes: MAX_ATTACHMENT_BYTES,
    async put(key, bytes, meta) {
      await bucket.put(key, bytes, {
        httpMetadata: { contentType: meta.contentType },
        customMetadata: { taskId: meta.taskId, uploaderId: meta.uploaderId },
      });
    },
    async get(key) {
      const object = await bucket.get(key);
      return object ? (object.body as unknown as ReadableStream<Uint8Array>) : null;
    },
    async delete(key) {
      await bucket.delete(key);
    },
    async deleteMany(keys) {
      for (let i = 0; i < keys.length; i += 1000) {
        try {
          await bucket.delete(keys.slice(i, i + 1000));
        } catch (err) {
          console.error("R2 purge failed; objects orphaned", { count: keys.length - i, err });
        }
      }
    },
  };
}

/** D1 returns a BLOB as an ArrayBuffer, a typed array or (in some runtimes) a plain array of numbers. */
export function toBytes(value: unknown): Uint8Array | null {
  if (value == null) return null;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (Array.isArray(value)) return Uint8Array.from(value as number[]);
  return null;
}

export function d1Store(db: D1Database, maxBytes = D1_DEFAULT_MAX_BYTES): AttachmentStore {
  const readChunk = async (key: string, idx: number): Promise<Uint8Array | null> => {
    const row = await db
      .prepare("SELECT data FROM attachment_blobs WHERE key = ?1 AND idx = ?2")
      .bind(key, idx)
      .first<{ data: unknown }>();
    return row ? toBytes(row.data) : null;
  };

  return {
    kind: "d1",
    maxBytes,
    async put(key, bytes) {
      const insert = db.prepare("INSERT INTO attachment_blobs (key, idx, data) VALUES (?1, ?2, ?3)");
      const statements = [];
      for (let offset = 0, idx = 0; offset < bytes.byteLength; offset += D1_CHUNK_BYTES, idx++) {
        // Copy each piece into its own ArrayBuffer: that is the form D1 binds as a BLOB.
        statements.push(insert.bind(key, idx, bytes.slice(offset, offset + D1_CHUNK_BYTES).buffer));
      }
      if (statements.length === 0) throw new Error("Refusing to store an empty file");
      // One batch is one transaction: a file is stored completely or not at all.
      await db.batch(statements);
    },
    async get(key, expectedSize) {
      const first = await readChunk(key, 0);
      if (!first) return null;
      let idx = 0;
      let delivered = 0;
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          const chunk = idx === 0 ? first : await readChunk(key, idx);
          if (!chunk) {
            if (expectedSize !== undefined && delivered !== expectedSize) {
              controller.error(new Error("Stored file is incomplete"));
            } else controller.close();
            return;
          }
          idx++;
          delivered += chunk.byteLength;
          controller.enqueue(chunk);
        },
      });
    },
    async delete(key) {
      await db.prepare("DELETE FROM attachment_blobs WHERE key = ?1").bind(key).run();
    },
    async deleteMany(keys) {
      // D1 allows 100 bound parameters per statement.
      for (let i = 0; i < keys.length; i += 50) {
        const part = keys.slice(i, i + 50);
        try {
          await db
            .prepare(`DELETE FROM attachment_blobs WHERE key IN (${part.map((_, n) => `?${n + 1}`).join(",")})`)
            .bind(...part)
            .run();
        } catch (err) {
          console.error("D1 attachment purge failed; file data orphaned", { count: keys.length - i, err });
        }
      }
    },
  };
}
