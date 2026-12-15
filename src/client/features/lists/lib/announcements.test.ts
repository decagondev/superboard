import { describe, expect, it } from "vitest";
import type { Active, Over } from "@dnd-kit/core";
import { SCREEN_READER_INSTRUCTIONS, boardLookup, buildAnnouncements, calendarLookup } from "./announcements";

const lists = [
  { id: "todo", title: "To Do", position: 1024 },
  { id: "done", title: "Done", position: 2048 },
];
const tasks = [
  { id: "a", title: "Fix login", listId: "todo", position: 1024 },
  { id: "b", title: "Write docs", listId: "todo", position: 2048 },
  { id: "c", title: "Ship it", listId: "done", position: 1024 },
];
const prefixes = { column: "col:", listDrop: "list:" };
const act = (id: string) => ({ active: { id } as Active });
const over = (active: string, id: string) => ({ active: { id: active } as Active, over: { id } as Over });

describe("drag announcements (S24 unit)", () => {
  const a = buildAnnouncements(boardLookup(lists, tasks, prefixes));

  it("announces pickup, move, drop and cancel in plain language (never raw ids)", () => {
    expect(a.onDragStart!(act("a") as never)).toBe("Picked up card Fix login.");
    expect(a.onDragOver!(over("a", "b") as never)).toBe("Card Fix login is over To Do, position 2 of 2.");
    expect(a.onDragOver!(over("a", "c") as never)).toBe("Card Fix login is over Done, position 1 of 1.");
    expect(a.onDragEnd!(over("a", "c") as never)).toBe("Dropped card Fix login on Done, position 1 of 1.");
    expect(a.onDragCancel!(act("a") as never)).toBe("Move cancelled. Card Fix login stays where it was.");
  });

  it("describes dropping on an empty or whole list and on columns", () => {
    expect(a.onDragOver!(over("a", "list:done") as never)).toBe("Card Fix login is over the end of Done.");
    expect(a.onDragStart!(act("col:done") as never)).toBe("Picked up list Done.");
    expect(a.onDragOver!(over("col:todo", "col:done") as never)).toBe("List To Do is over position 2 of 2.");
    expect(a.onDragEnd!(over("col:todo", "col:done") as never)).toBe("Dropped list To Do on position 2 of 2.");
  });

  it("handles no drop target and unknown ids gracefully", () => {
    expect(a.onDragOver!({ active: { id: "a" } as Active, over: null } as never)).toBe("Card Fix login is not over a drop target.");
    expect(a.onDragEnd!({ active: { id: "a" } as Active, over: null } as never)).toBe("Dropped card Fix login. Nothing changed.");
    expect(a.onDragStart!(act("zzz") as never)).toBe("Picked up item.");
    expect(a.onDragOver!(over("a", "a") as never)).toBeUndefined(); // hovering over itself: stay quiet
    expect(a.onDragOver!(over("a", "ghost") as never)).toBeUndefined();
  });

  it("gives screen-reader instructions that name the control to use", () => {
    expect(SCREEN_READER_INSTRUCTIONS.draggable).toMatch(/Move button/);
    expect(SCREEN_READER_INSTRUCTIONS.draggable).toMatch(/Escape/);
  });
});

describe("calendar announcements (S24 unit)", () => {
  const a = buildAnnouncements(calendarLookup([{ id: "t1", title: "Ship release" }], "day:"));

  it("reads the day as a full date and handles the unscheduled area", () => {
    expect(a.onDragStart!(act("t1") as never)).toBe("Picked up task Ship release.");
    expect(a.onDragOver!(over("t1", "day:2026-12-15") as never)).toBe("Task Ship release is over Tuesday, December 15.");
    expect(a.onDragEnd!(over("t1", "day:2026-12-15") as never)).toBe("Dropped task Ship release on Tuesday, December 15.");
    expect(a.onDragEnd!(over("t1", "day:none") as never)).toBe("Dropped task Ship release on the no due date area.");
    expect(a.onDragOver!(over("t1", "day:garbage") as never)).toBeUndefined();
  });
});
