import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { createTestD1, type TestD1Database } from "./d1-mock";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "drizzle/migrations");

/**
 * Applies all generated Drizzle SQL migrations in `drizzle/migrations/` to a fresh in-memory D1 DB.
 */
export function applyMigrationsToTestD1(db: TestD1Database): void {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const raw = readFileSync(path.join(MIGRATIONS_DIR, file), "utf-8");
    const statements = raw
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sql of statements) {
      db.sqlite.exec(sql);
    }
  }
}

export function createMigratedTestDb(): {
  d1: TestD1Database;
  db: DrizzleD1Database<typeof schema>;
} {
  const d1 = createTestD1();
  applyMigrationsToTestD1(d1);
  const db = drizzle(d1, { schema });
  return { d1, db };
}
