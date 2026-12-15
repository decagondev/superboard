import { describe, expect, it, vi } from "vitest";
import {
  D1_CHUNK_BYTES,
  D1_DEFAULT_MAX_BYTES,
  d1Store,
  getAttachmentStore,
  getStoreByKind,
  r2Store,
  selectStorageKind,
  toBytes,
} from "./attachment-store";
import { MAX_ATTACHMENT_BYTES } from "@shared/validators/attachment";
import { createMigratedTestDb } from "../test-utils/migrations";
import { createTestR2 } from "../test-utils/r2-mock";
import type { Bindings } from "../types";

const META = { contentType: "application/pdf", taskId: "t", uploaderId: "u" };
function bytesOf(n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 31 + 7) & 255; // a repeating pattern that is not constant, so a misplaced chunk is detected
  return out;
}
/** Fast byte comparison: Vitest's toEqual walks large typed arrays element by element. */
const same = (a: Uint8Array | null, b: Uint8Array) => a !== null && a.byteLength === b.byteLength && Buffer.compare(a, b) === 0;
async function read(stream: ReadableStream<Uint8Array> | null) {
  return stream ? new Uint8Array(await new Response(stream).arrayBuffer()) : null;
}
const rows = (d1: ReturnType<typeof createMigratedTestDb>["d1"]) =>
  (d1.sqlite.prepare("SELECT key, idx, length(data) AS n FROM attachment_blobs ORDER BY key, idx").all() as { key: string; idx: number; n: number }[]);

describe("selectStorageKind", () => {
  it("defaults to d1 and only switches on an explicit r2", () => {
    expect(selectStorageKind({})).toBe("d1");
    expect(selectStorageKind({ ATTACHMENT_STORAGE: "" })).toBe("d1");
    expect(selectStorageKind({ ATTACHMENT_STORAGE: "d1" })).toBe("d1");
    expect(selectStorageKind({ ATTACHMENT_STORAGE: "r2" })).toBe("r2");
    expect(selectStorageKind({ ATTACHMENT_STORAGE: "  R2 " })).toBe("r2");
    expect(selectStorageKind({ ATTACHMENT_STORAGE: "s3" })).toBe("d1");
  });
});

describe("getAttachmentStore / getStoreByKind", () => {
  const { d1 } = createMigratedTestDb();
  const r2 = createTestR2();
  const env = (over: Partial<Bindings>) => ({ DB: d1, BETTER_AUTH_SECRET: "x", BETTER_AUTH_URL: "y", ...over }) as Bindings;

  it("uses D1 by default, even when a bucket is bound", () => {
    expect(getAttachmentStore(env({}))?.kind).toBe("d1");
    expect(getAttachmentStore(env({ ATTACHMENTS: r2.bucket }))?.kind).toBe("d1");
  });
  it("uses R2 only when selected, and is unavailable (null) when selected without a bucket", () => {
    expect(getAttachmentStore(env({ ATTACHMENT_STORAGE: "r2", ATTACHMENTS: r2.bucket }))?.kind).toBe("r2");
    expect(getAttachmentStore(env({ ATTACHMENT_STORAGE: "r2" }))).toBeNull();
  });
  it("can always reach D1 files, and R2 files only while the bucket is bound", () => {
    expect(getStoreByKind(env({}), "d1")).not.toBeNull();
    expect(getStoreByKind(env({}), "r2")).toBeNull();
    expect(getStoreByKind(env({ ATTACHMENTS: r2.bucket }), "r2")).not.toBeNull();
  });
  it("caps D1 files at the default, lets ATTACHMENT_MAX_BYTES lower it, and never lets it exceed the global maximum", () => {
    expect(getAttachmentStore(env({}))?.maxBytes).toBe(D1_DEFAULT_MAX_BYTES);
    expect(getAttachmentStore(env({ ATTACHMENT_MAX_BYTES: "1000" }))?.maxBytes).toBe(1000);
    expect(getAttachmentStore(env({ ATTACHMENT_MAX_BYTES: "999999999999" }))?.maxBytes).toBe(MAX_ATTACHMENT_BYTES);
    expect(getAttachmentStore(env({ ATTACHMENT_MAX_BYTES: "nonsense" }))?.maxBytes).toBe(D1_DEFAULT_MAX_BYTES);
    expect(getAttachmentStore(env({ ATTACHMENT_MAX_BYTES: "-5" }))?.maxBytes).toBe(D1_DEFAULT_MAX_BYTES);
    expect(getAttachmentStore(env({ ATTACHMENT_STORAGE: "r2", ATTACHMENTS: r2.bucket }))?.maxBytes).toBe(MAX_ATTACHMENT_BYTES);
  });
});

describe("d1Store", () => {
  it("round-trips files of awkward sizes byte for byte, around the chunk boundary", async () => {
    const { d1 } = createMigratedTestDb();
    const store = d1Store(d1);
    for (const size of [1, 2, D1_CHUNK_BYTES - 1, D1_CHUNK_BYTES, D1_CHUNK_BYTES + 1, 2 * D1_CHUNK_BYTES, 2 * D1_CHUNK_BYTES + 17]) {
      const data = bytesOf(size);
      await store.put(`k${size}`, data, META);
      const back = await read(await store.get(`k${size}`, size));
      expect(same(back, data), `size ${size}`).toBe(true);
    }
  });

  it("splits a file into chunks that fit a D1 row, in order", async () => {
    const { d1 } = createMigratedTestDb();
    await d1Store(d1).put("big", bytesOf(2 * D1_CHUNK_BYTES + 5), META);
    expect(rows(d1)).toEqual([
      { key: "big", idx: 0, n: D1_CHUNK_BYTES },
      { key: "big", idx: 1, n: D1_CHUNK_BYTES },
      { key: "big", idx: 2, n: 5 },
    ]);
    expect(D1_CHUNK_BYTES).toBeLessThan(2_000_000); // D1's per-row limit
  });

  it("returns null for a file that is not there", async () => {
    const { d1 } = createMigratedTestDb();
    expect(await d1Store(d1).get("missing")).toBeNull();
  });

  it("refuses an empty file and stores nothing", async () => {
    const { d1 } = createMigratedTestDb();
    await expect(d1Store(d1).put("e", new Uint8Array(0), META)).rejects.toThrow(/empty/);
    expect(rows(d1)).toEqual([]);
  });

  it("stores a file completely or not at all (one batch is one transaction)", async () => {
    const { d1 } = createMigratedTestDb();
    const store = d1Store(d1);
    await store.put("dup", bytesOf(10), META);
    // a second put under the same key collides on chunk 0 and must leave the first file untouched
    await expect(store.put("dup", bytesOf(2 * D1_CHUNK_BYTES), META)).rejects.toBeTruthy();
    expect(rows(d1)).toEqual([{ key: "dup", idx: 0, n: 10 }]);
  });

  it("errors the stream instead of silently truncating when a chunk is missing", async () => {
    const { d1 } = createMigratedTestDb();
    const store = d1Store(d1);
    await store.put("t", bytesOf(2 * D1_CHUNK_BYTES + 5), META);
    d1.sqlite.exec("DELETE FROM attachment_blobs WHERE idx = 1");
    await expect(read(await store.get("t", 2 * D1_CHUNK_BYTES + 5))).rejects.toThrow(/incomplete/);
  });

  it("deletes one file, or many (more than one SQL statement's worth), without touching others", async () => {
    const { d1 } = createMigratedTestDb();
    const store = d1Store(d1);
    for (let i = 0; i < 120; i++) await store.put(`bulk${i}`, bytesOf(3), META);
    await store.put("keep", bytesOf(3), META);
    await store.delete("bulk0");
    expect(rows(d1)).toHaveLength(120);
    await store.deleteMany(Array.from({ length: 119 }, (_, i) => `bulk${i + 1}`));
    expect(rows(d1)).toEqual([{ key: "keep", idx: 0, n: 3 }]);
    await expect(store.deleteMany([])).resolves.toBeUndefined();
  });

  it("deleteMany logs and swallows a failure rather than breaking the request that triggered it", async () => {
    const { d1 } = createMigratedTestDb();
    d1.sqlite.exec("DROP TABLE attachment_blobs");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(d1Store(d1).deleteMany(["a", "b"])).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("toBytes (D1 returns BLOBs in different shapes)", () => {
  it("accepts typed arrays, views, ArrayBuffers and plain number arrays, and rejects anything else", () => {
    const want = [1, 2, 3];
    expect([...toBytes(new Uint8Array(want))!]).toEqual(want);
    expect([...toBytes(new Uint8Array(want).buffer)!]).toEqual(want);
    expect([...toBytes(want)!]).toEqual(want);
    expect([...toBytes(new DataView(new Uint8Array([9, 1, 2, 3]).buffer, 1, 3))!]).toEqual(want);
    expect(toBytes(null)).toBeNull();
    expect(toBytes("text")).toBeNull();
  });
});

describe("r2Store", () => {
  it("stores with content type and metadata, reads back, and deletes one or many (in pages of 1000)", async () => {
    const r2 = createTestR2();
    const store = r2Store(r2.bucket);
    await store.put("a", bytesOf(5), META);
    expect(r2.store.get("a")).toMatchObject({ contentType: "application/pdf", customMetadata: { taskId: "t", uploaderId: "u" } });
    expect(await read(await store.get("a"))).toEqual(bytesOf(5));
    expect(await store.get("nope")).toBeNull();
    await store.delete("a");
    expect(r2.store.size).toBe(0);
    for (let i = 0; i < 1500; i++) r2.store.set(`k${i}`, { bytes: new Uint8Array(1), customMetadata: {} });
    await store.deleteMany(Array.from({ length: 1500 }, (_, i) => `k${i}`));
    expect(r2.store.size).toBe(0);
  });
});
