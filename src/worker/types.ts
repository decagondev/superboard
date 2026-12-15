import type { D1Database, DurableObjectNamespace, R2Bucket } from "@cloudflare/workers-types";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./db/schema";

export type Bindings = {
  DB: D1Database;
  /** R2 bucket for task attachments. Optional: only needed when `ATTACHMENT_STORAGE` is `r2`. */
  ATTACHMENTS?: R2Bucket;
  /** Where attachment bytes are stored: "d1" (default, no extra service) or "r2". See lib/attachment-store.ts. */
  ATTACHMENT_STORAGE?: string;
  /** Optional lower per-file cap in bytes for the D1 backend (never above the 10 MB maximum). */
  ATTACHMENT_MAX_BYTES?: string;
  /** One BoardRoom Durable Object per board for real-time sync. Optional: without it, sync is simply off. */
  BOARD_ROOM?: DurableObjectNamespace;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
};

/** Platform role (see `users.role`): not the per-workspace admin/member role. */
export type PlatformRole = "user" | "admin";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: PlatformRole;
};

export type Variables = {
  db: DrizzleD1Database<typeof schema>;
  userId: string | null;
  user: AuthUser | null;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};
