import type { D1Database } from "@cloudflare/workers-types";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./db/schema";

export type Bindings = {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
};

export type Variables = {
  db: DrizzleD1Database<typeof schema>;
  userId: string | null;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};
