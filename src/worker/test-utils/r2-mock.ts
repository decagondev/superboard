import type { R2Bucket } from "@cloudflare/workers-types";

type StoredObject = {
  bytes: Uint8Array;
  contentType?: string;
  customMetadata: Record<string, string>;
};

export interface TestR2Bucket {
  /** The in-memory contents, keyed by object key. Inspect it to assert on cleanup. */
  store: Map<string, StoredObject>;
  /** When set, the next `put` rejects (to test compensation / error handling). */
  failNextPut: boolean;
  /** Typed view for use as the `ATTACHMENTS` binding. */
  bucket: R2Bucket;
}

async function toBytes(value: unknown): Promise<Uint8Array> {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  if (value && typeof (value as ReadableStream).getReader === "function") {
    return new Uint8Array(await new Response(value as ReadableStream).arrayBuffer());
  }
  throw new Error("Unsupported R2 value in test double");
}

/** In-memory stand-in for the R2 operations the Worker uses (put / get / head / delete). */
export function createTestR2(): TestR2Bucket {
  const store = new Map<string, StoredObject>();
  const state = { failNextPut: false };

  const api = {
    async put(
      key: string,
      value: unknown,
      options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> }
    ) {
      if (state.failNextPut) {
        state.failNextPut = false;
        throw new Error("Simulated R2 outage");
      }
      const bytes = await toBytes(value);
      store.set(key, {
        bytes,
        contentType: options?.httpMetadata?.contentType,
        customMetadata: options?.customMetadata ?? {},
      });
      return { key, size: bytes.byteLength };
    },
    async get(key: string) {
      const obj = store.get(key);
      if (!obj) return null;
      return {
        key,
        size: obj.bytes.byteLength,
        httpMetadata: { contentType: obj.contentType },
        customMetadata: obj.customMetadata,
        body: new Blob([obj.bytes as unknown as ArrayBuffer]).stream(),
        arrayBuffer: async () => obj.bytes.slice().buffer,
      };
    },
    async head(key: string) {
      const obj = store.get(key);
      return obj ? { key, size: obj.bytes.byteLength, httpMetadata: { contentType: obj.contentType } } : null;
    },
    async delete(keys: string | string[]) {
      for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k);
    },
  };

  return {
    store,
    get failNextPut() {
      return state.failNextPut;
    },
    set failNextPut(v: boolean) {
      state.failNextPut = v;
    },
    bucket: api as unknown as R2Bucket,
  };
}
