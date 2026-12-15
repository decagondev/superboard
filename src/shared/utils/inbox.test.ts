import { describe, expect, it } from "vitest";
import { bucketFor, groupInbox } from "./inbox";

const item = (id: string, dueDate: string | null, priority = "medium") => ({ id, dueDate, priority });
const d = (key: string) => `${key}T00:00:00.000Z`;
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

describe("inbox grouping (S21 unit)", () => {
  it("buckets by calendar day relative to today", () => {
    expect(bucketFor(d("2026-12-13"), "2026-12-14")).toBe("overdue");
    expect(bucketFor(d("2026-12-14"), "2026-12-14")).toBe("today");
    expect(bucketFor(d("2026-12-15"), "2026-12-14")).toBe("upcoming");
    expect(bucketFor(null, "2026-12-14")).toBe("noDate");
    // month and year boundaries compare as dates, not strings of mixed width
    expect(bucketFor(d("2026-11-30"), "2026-12-01")).toBe("overdue");
    expect(bucketFor(d("2027-01-01"), "2026-12-31")).toBe("upcoming");
  });

  it("is time-of-day independent: any instant on today's date is 'today'", () => {
    expect(bucketFor("2026-12-14T23:59:59.999Z", "2026-12-14")).toBe("today");
    expect(bucketFor("2026-12-14T00:00:00.000Z", "2026-12-14")).toBe("today");
  });

  it("sorts overdue/upcoming by date then urgency, today/noDate by urgency, ties by id", () => {
    const g = groupInbox(
      [
        item("o3", d("2026-12-12"), "low"),
        item("o1", d("2026-12-10"), "low"),
        item("o2", d("2026-12-12"), "urgent"),
        item("t2", d("2026-12-14"), "high"),
        item("t1", d("2026-12-14"), "urgent"),
        item("u2", d("2026-12-20")),
        item("u1", d("2026-12-15")),
        item("n2", null, "low"),
        item("n1", null, "high"),
        item("n0", null, "high"),
      ],
      "2026-12-14"
    );
    expect(ids(g.overdue)).toEqual(["o1", "o2", "o3"]);
    expect(ids(g.today)).toEqual(["t1", "t2"]);
    expect(ids(g.upcoming)).toEqual(["u1", "u2"]);
    expect(ids(g.noDate)).toEqual(["n0", "n1", "n2"]);
  });

  it("returns four empty buckets for no input and tolerates unknown priorities", () => {
    expect(groupInbox([], "2026-12-14")).toEqual({ overdue: [], today: [], upcoming: [], noDate: [] });
    const g = groupInbox([item("a", null, "weird"), item("b", null, "urgent")], "2026-12-14");
    expect(ids(g.noDate)).toEqual(["b", "a"]);
  });
});
