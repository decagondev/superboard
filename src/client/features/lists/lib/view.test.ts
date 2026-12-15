import { describe, expect, it } from "vitest";
import { groupIntoSections, parseView } from "./view";

const list = (id: string, position: number) => ({ id, title: id, position });
const task = (id: string, listId: string, position: number, isCompleted = false) => ({
  id,
  listId,
  position,
  isCompleted,
});

describe("view helpers (S19 unit)", () => {
  it("parses the ?view= param and falls back to the board", () => {
    expect(parseView("list")).toBe("list");
    expect(parseView("board")).toBe("board");
    expect(parseView(null)).toBe("board");
    expect(parseView(undefined)).toBe("board");
    expect(parseView("calendar")).toBe("calendar");
    expect(parseView("gantt")).toBe("board"); // unknown views fall back
    expect(parseView("<script>")).toBe("board");
  });

  it("groups tasks under lists in column order, cards in position order, including empty lists", () => {
    const sections = groupIntoSections(
      [list("done", 2048), list("todo", 1024), list("empty", 3072)],
      [task("c", "todo", 3072), task("a", "todo", 1024, true), task("b", "todo", 2048), task("x", "done", 1024, true)]
    );
    expect(sections.map((s) => s.list.id)).toEqual(["todo", "done", "empty"]);
    expect(sections[0].tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(sections.map((s) => s.doneCount)).toEqual([1, 1, 0]);
    expect(sections[2].tasks).toEqual([]);
  });

  it("ignores tasks whose list is not part of the board", () => {
    const sections = groupIntoSections([list("todo", 1)], [task("a", "ghost", 1)]);
    expect(sections[0].tasks).toEqual([]);
  });
});
