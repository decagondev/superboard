import type { D1Database, DurableObjectNamespace, R2Bucket } from "@cloudflare/workers-types";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./db/schema";

export type Bindings = {
  DB: D1Database;
  /** R2 bucket for task attachments. Optional so environments without storage degrade to 503. */
  ATTACHMENTS?: R2Bucket;
  /** One BoardRoom Durable Object per board for real-time sync. Optional: without it, sync is simply off. */
  BOARD_ROOM?: DurableObjectNamespace;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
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
