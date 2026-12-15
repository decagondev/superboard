import { DatabaseSync } from "node:sqlite";
import type {
  D1Database,
  D1ExecResult,
  D1PreparedStatement,
  D1Result,
} from "@cloudflare/workers-types";

type SqlValue = string | number | bigint | Uint8Array | null;

function normalizeParam(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return Math.floor(value.getTime() / 1000);
  // D1 binds an ArrayBuffer as a BLOB.
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  return JSON.stringify(value);
}

class SqliteD1PreparedStatement implements D1PreparedStatement {
  constructor(
    private readonly sqlite: DatabaseSync,
    private readonly query: string,
    private readonly params: SqlValue[] = []
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteD1PreparedStatement(
      this.sqlite,
      this.query,
      values.map(normalizeParam)
    );
  }

  private isSelectLike(): boolean {
    const trimmed = this.query.trimStart().toUpperCase();
    return (
      trimmed.startsWith("SELECT") ||
      trimmed.startsWith("PRAGMA") ||
      trimmed.startsWith("WITH") ||
      trimmed.includes("RETURNING")
    );
  }

  private executeAll<T = Record<string, unknown>>(): D1Result<T> {
    const stmt = this.sqlite.prepare(this.query);
    if (this.isSelectLike()) {
      const rows = stmt.all(...this.params) as T[];
      return {
        results: rows,
        success: true,
        meta: {
          duration: 0,
          size_after: 0,
          rows_read: rows.length,
          rows_written: 0,
          last_row_id: 0,
          changed_db: false,
          changes: 0,
        },
      };
    }
    const info = stmt.run(...this.params);
    return {
      results: [] as T[],
      success: true,
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: Number(info.changes),
        last_row_id: Number(info.lastInsertRowid),
        changed_db: Number(info.changes) > 0,
        changes: Number(info.changes),
      },
    };
  }

  async first<T = unknown>(colName?: string): Promise<T | null> {
    const res = this.executeAll<Record<string, unknown>>();
    const row = res.results[0];
    if (!row) return null;
    if (colName) {
      return (row[colName] ?? null) as T | null;
    }
    return row as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeAll<T>();
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeAll<T>();
  }

  async raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  async raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(
    options?: { columnNames?: boolean }
  ): Promise<T[] | [string[], ...T[]]> {
    const stmt = this.sqlite.prepare(this.query);

    // Real D1 `raw()` is positional, so duplicate column names (e.g. `tasks.title` and
    // `lists.title` in a join) stay distinct. Object rows would collapse them, so prefer
    // node:sqlite's array mode and only fall back to object keys on runtimes without it.
    if (typeof stmt.setReturnArrays === "function" && typeof stmt.columns === "function") {
      stmt.setReturnArrays(true);
      const rows = stmt.all(...this.params) as unknown as T[];
      const cols = stmt.columns().map((c) => c.name);
      return options?.columnNames ? ([cols, ...rows] as [string[], ...T[]]) : rows;
    }

    const rows = stmt.all(...this.params) as Record<string, unknown>[];
    if (rows.length === 0) {
      return options?.columnNames ? ([[]] as [string[], ...T[]]) : [];
    }
    const cols = Object.keys(rows[0]);
    const values = rows.map((row) => cols.map((c) => row[c])) as T[];
    if (options?.columnNames) {
      return [cols, ...values];
    }
    return values;
  }
}

export interface TestD1Database extends D1Database {
  sqlite: DatabaseSync;
  close(): void;
}

/**
 * Creates an in-memory SQLite-backed D1Database compatible with Drizzle ORM (`drizzle-orm/d1`).
 * Enables SQLite foreign key constraints so cascade behaviors match production D1.
 */
export function createTestD1(initSql?: string): TestD1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  if (initSql) {
    sqlite.exec(initSql);
  }

  const d1: TestD1Database = {
    sqlite,
    close() {
      sqlite.close();
    },
    prepare(query: string) {
      return new SqliteD1PreparedStatement(sqlite, query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      sqlite.exec("BEGIN");
      try {
        const results: D1Result<T>[] = [];
        for (const stmt of statements) {
          results.push(await stmt.all<T>());
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    withSession() {
      return d1 as unknown as ReturnType<D1Database["withSession"]>;
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  };

  return d1;
}

/**
 * Returns a D1Database stub whose statements always reject, for testing 500 error & rollback paths.
 */
export function createFailingD1(message = "Simulated D1 failure"): D1Database {
  const fail = async () => {
    throw new Error(message);
  };
  const failingStmt = {
    bind: () => failingStmt,
    first: fail,
    run: fail,
    all: fail,
    raw: fail,
  } as unknown as D1PreparedStatement;

  return {
    prepare: () => failingStmt,
    batch: fail,
    exec: fail,
    withSession: () => {
      throw new Error(message);
    },
    dump: fail,
  } as unknown as D1Database;
}
