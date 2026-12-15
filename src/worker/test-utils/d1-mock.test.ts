import { describe, expect, it } from "vitest";
import { createTestD1 } from "./d1-mock";

describe("test D1 adapter fidelity (BUG-008 regression)", () => {
  it("raw() keeps duplicate column names positional, like real D1", async () => {
    const d1 = createTestD1(`
      CREATE TABLE tasks (id TEXT, title TEXT);
      CREATE TABLE lists (id TEXT, title TEXT);
      INSERT INTO tasks VALUES ('t1', 'Task title');
      INSERT INTO lists VALUES ('l1', 'List title');
    `);
    try {
      const rows = await d1
        .prepare("SELECT tasks.id, tasks.title, lists.id, lists.title FROM tasks JOIN lists")
        .raw();
      expect(rows).toEqual([["t1", "Task title", "l1", "List title"]]);

      const withNames = await d1.prepare("SELECT tasks.title, lists.title FROM tasks JOIN lists").raw({ columnNames: true });
      expect(withNames).toEqual([["title", "title"], ["Task title", "List title"]]);
    } finally {
      d1.close();
    }
  });

  it("raw() still works for empty results and plain selects", async () => {
    const d1 = createTestD1("CREATE TABLE t (a INTEGER, b TEXT); INSERT INTO t VALUES (1, 'x');");
    try {
      expect(await d1.prepare("SELECT a, b FROM t WHERE a = 99").raw()).toEqual([]);
      expect(await d1.prepare("SELECT a, b FROM t").raw()).toEqual([[1, "x"]]);
      expect((await d1.prepare("SELECT a FROM t WHERE a = 99").raw({ columnNames: true }))[0]).toEqual(["a"]);
    } finally {
      d1.close();
    }
  });
});
