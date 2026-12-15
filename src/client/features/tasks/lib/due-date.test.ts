import { describe, expect, it } from "vitest";
import { dueDateInputValue, dueDateStatus, formatDueDate } from "./due-date";

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h, 0, 0);

describe("due date helpers (S13 unit)", () => {
  it("round-trips the stored UTC-midnight value to the date input value", () => {
    expect(dueDateInputValue("2026-12-24T00:00:00.000Z")).toBe("2026-12-24");
    expect(dueDateInputValue(null)).toBe("");
  });

  it("classifies by calendar day, independent of time of day", () => {
    const due = "2026-12-24T00:00:00.000Z";
    expect(dueDateStatus(due, false, local(2026, 12, 23, 23))).toBe("upcoming");
    expect(dueDateStatus(due, false, local(2026, 12, 24, 0))).toBe("today");
    expect(dueDateStatus(due, false, local(2026, 12, 24, 23))).toBe("today");
    expect(dueDateStatus(due, false, local(2026, 12, 25, 0))).toBe("overdue");
  });

  it("never marks completed or undated tasks", () => {
    expect(dueDateStatus("2020-01-01T00:00:00.000Z", true)).toBeNull();
    expect(dueDateStatus(null, false)).toBeNull();
  });

  it("formats in UTC so the displayed day matches the stored day", () => {
    expect(formatDueDate("2026-12-24T00:00:00.000Z")).toMatch(/24/);
  });
});
