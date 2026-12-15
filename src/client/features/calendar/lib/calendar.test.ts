import { describe, expect, it } from "vitest";
import {
  formatMonthParam,
  groupByDueDate,
  localTodayKey,
  monthGrid,
  parseMonth,
  resolveDrop,
  shiftMonth,
  toDateKey,
} from "./calendar";

describe("calendar maths (S20 unit)", () => {
  it("builds a stable 6x7 grid starting on the configured weekday", () => {
    // December 2026 starts on a Tuesday
    const grid = monthGrid({ year: 2026, month: 11 });
    expect(grid).toHaveLength(6);
    grid.forEach((w) => expect(w).toHaveLength(7));
    expect(grid[0][0]).toMatchObject({ key: "2026-11-29", inMonth: false }); // Sunday before
    expect(grid[0][2]).toMatchObject({ key: "2026-12-01", day: 1, inMonth: true });
    expect(grid[4][4]).toMatchObject({ key: "2026-12-31", inMonth: true });
    expect(grid[5][0].inMonth).toBe(false);
    // Monday-first variant
    expect(monthGrid({ year: 2026, month: 11 }, 1)[0][0].key).toBe("2026-11-30");
  });

  it("handles leap years, month-length edges and a month that begins on the week start", () => {
    const feb2028 = monthGrid({ year: 2028, month: 1 }).flat();
    expect(feb2028.filter((d) => d.inMonth)).toHaveLength(29);
    expect(feb2028.some((d) => d.key === "2028-02-29" && d.inMonth)).toBe(true);
    const feb2026 = monthGrid({ year: 2026, month: 1 }).flat();
    expect(feb2026.filter((d) => d.inMonth)).toHaveLength(28);
    expect(monthGrid({ year: 2026, month: 1 })[0][0].key).toBe("2026-02-01"); // Sunday start, no leading days
    // every key is unique and consecutive
    const keys = monthGrid({ year: 2026, month: 11 }).flat().map((d) => d.key);
    expect(new Set(keys).size).toBe(42);
    expect([...keys].sort()).toEqual(keys);
  });

  it("shifts months across year boundaries in both directions", () => {
    expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth({ year: 2026, month: 5 }, -18)).toEqual({ year: 2024, month: 11 });
    expect(shiftMonth({ year: 2026, month: 5 }, 0)).toEqual({ year: 2026, month: 5 });
  });

  it("parses and formats the ?month= param, falling back for invalid input", () => {
    const fb = { year: 2026, month: 3 };
    expect(parseMonth("2026-12", fb)).toEqual({ year: 2026, month: 11 });
    expect(parseMonth("2026-13", fb)).toEqual(fb);
    expect(parseMonth("2026-00", fb)).toEqual(fb);
    expect(parseMonth("26-12", fb)).toEqual(fb);
    expect(parseMonth(null, fb)).toEqual(fb);
    expect(parseMonth("<script>", fb)).toEqual(fb);
    expect(formatMonthParam({ year: 2026, month: 0 })).toBe("2026-01");
    expect(parseMonth(formatMonthParam({ year: 2031, month: 8 }), fb)).toEqual({ year: 2031, month: 8 });
  });

  it("groups tasks by their due date key in card order and skips undated ones", () => {
    const g = groupByDueDate([
      { id: "b", dueDate: "2026-12-24T00:00:00.000Z", position: 2048 },
      { id: "a", dueDate: "2026-12-24T00:00:00.000Z", position: 1024 },
      { id: "c", dueDate: "2026-12-25T00:00:00.000Z", position: 1024 },
      { id: "n", dueDate: null, position: 1 },
    ]);
    expect(g.get("2026-12-24")!.map((t) => t.id)).toEqual(["a", "b"]);
    expect(g.get("2026-12-25")!.map((t) => t.id)).toEqual(["c"]);
    expect([...g.keys()]).toHaveLength(2);
  });

  it("formats date keys from UTC dates and local 'today'", () => {
    expect(toDateKey(new Date("2026-01-05T23:59:59.999Z"))).toBe("2026-01-05");
    expect(localTodayKey(new Date(2026, 11, 14, 23, 59))).toBe("2026-12-14");
  });
});

describe("resolveDrop (S20 unit)", () => {
  const dated = { dueDate: "2026-12-24T00:00:00.000Z" };
  const undated = { dueDate: null };

  it("moves a task to another day", () => {
    expect(resolveDrop(dated, "day:2026-12-31")).toEqual({ changed: true, dueDate: "2026-12-31" });
    expect(resolveDrop(undated, "day:2026-12-31")).toEqual({ changed: true, dueDate: "2026-12-31" });
  });

  it("is a no-op when dropped on the same day, an unknown target or nothing", () => {
    expect(resolveDrop(dated, "day:2026-12-24")).toEqual({ changed: false });
    expect(resolveDrop(dated, "task:abc")).toEqual({ changed: false });
    expect(resolveDrop(dated, null)).toEqual({ changed: false });
    expect(resolveDrop(dated, undefined)).toEqual({ changed: false });
  });

  it("clears the due date when dropped on the unscheduled area", () => {
    expect(resolveDrop(dated, "day:none")).toEqual({ changed: true, dueDate: null });
    expect(resolveDrop(undated, "day:none")).toEqual({ changed: false });
  });

  it("rejects malformed or impossible dates so no invalid PATCH is ever sent", () => {
    expect(resolveDrop(dated, "day:2026-02-31")).toEqual({ changed: false });
    expect(resolveDrop(dated, "day:garbage")).toEqual({ changed: false });
    expect(resolveDrop(dated, "day:2026-1-5")).toEqual({ changed: false });
  });
});
