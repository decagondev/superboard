import { describe, expect, it, vi } from "vitest";
import { buildCommands, rankCommands, scoreText, type Command, type PaletteContext } from "./commands";

const cmd = (id: string, label: string, section: Command["section"] = "Navigate", keywords?: string[]): Command => ({
  id,
  label,
  section,
  keywords,
  run: () => {},
});

describe("scoreText (S24 unit)", () => {
  it("ranks exact > prefix > word-prefix > substring > fuzzy > none", () => {
    const q = "board";
    const scores = [
      scoreText(q, "board"),
      scoreText(q, "Board view"),
      scoreText(q, "Go to board"),
      scoreText(q, "Dashboard"),
      scoreText("gtb", "Go to board"),
      scoreText(q, "Calendar"),
    ];
    expect(scores[0]).toBeGreaterThan(scores[1]);
    expect(scores[1]).toBeGreaterThan(scores[2]);
    expect(scores[2]).toBeGreaterThan(scores[3]);
    expect(scores[3]).toBeGreaterThan(scores[4]);
    expect(scores[4]).toBeGreaterThan(0);
    expect(scores[5]).toBe(0);
  });

  it("ignores case and diacritics, and treats an empty query as a match", () => {
    expect(scoreText("CAFE", "Café board")).toBeGreaterThan(0);
    expect(scoreText("", "anything")).toBe(1);
    expect(scoreText("   ", "anything")).toBe(1);
  });
});

describe("rankCommands (S24 unit)", () => {
  const commands = [
    cmd("1", "Go to My Tasks", "Navigate", ["inbox"]),
    cmd("2", "Go to board: Production"),
    cmd("3", "Go to board: Marketing"),
    cmd("4", "Switch to List view", "View"),
    cmd("5", 'Add card "x" to To Do', "Create"),
  ];
  const ids = (q: string) => rankCommands(commands, q).map((c) => c.id);

  it("with no query shows everything except Create, in original order", () => {
    expect(ids("")).toEqual(["1", "2", "3", "4"]);
  });

  it("filters by label or keyword and requires every term to match", () => {
    expect(ids("market")).toEqual(["3", "5"]);
    expect(ids("inbox")).toEqual(["1", "5"]);
    expect(ids("go prod")).toEqual(["2", "5"]);
    expect(ids("go zzz")).toEqual(["5"]);
  });

  it("puts better matches first, and Create commands always last once a query is typed", () => {
    expect(ids("list")).toEqual(["4", "5"]);
    expect(ids("go to my")[0]).toBe("1");
    expect(ids("anything").at(-1)).toBe("5");
  });
});

describe("buildCommands (S24 unit)", () => {
  const actions = {
    goToBoard: vi.fn(),
    goToBoards: vi.fn(),
    goToMyTasks: vi.fn(),
    setView: vi.fn(),
    clearFilters: vi.fn(),
    createTask: vi.fn(),
  };
  const base: PaletteContext = {
    boards: [
      { id: "b1", name: "Sprint" },
      { id: "b2", name: "Roadmap" },
    ],
    openBoard: null,
    lists: [],
    view: "board",
    actions,
  };

  it("offers navigation only when no board is open, and never create commands", () => {
    const ids = buildCommands(base, "buy milk").map((c) => c.id);
    expect(ids).toEqual(["nav:my-tasks", "nav:boards", "board:b1", "board:b2"]);
  });

  it("adds view switching (excluding the current view) and filters reset inside a board", () => {
    const ctx = { ...base, openBoard: { id: "b1", name: "Sprint" }, view: "list" as const };
    const ids = buildCommands(ctx, "").map((c) => c.id);
    expect(ids).toContain("view:board");
    expect(ids).toContain("view:calendar");
    expect(ids).not.toContain("view:list");
    expect(ids).toContain("action:clear-filters");
    expect(ids.some((id) => id.startsWith("create:"))).toBe(false); // nothing typed yet
  });

  it("offers one 'add card' command per list once a title is typed, and runs it with the trimmed title", () => {
    const ctx = {
      ...base,
      openBoard: { id: "b1", name: "Sprint" },
      lists: [
        { id: "l1", title: "To Do" },
        { id: "l2", title: "Done" },
      ],
    };
    const creates = buildCommands(ctx, "  Buy milk  ").filter((c) => c.section === "Create");
    expect(creates.map((c) => c.label)).toEqual(['Add card "Buy milk" to To Do (first list)', 'Add card "Buy milk" to Done']);
    creates[1].run();
    expect(actions.createTask).toHaveBeenCalledWith("l2", "Buy milk");
  });

  it("refuses over-long titles and runs navigation actions", () => {
    const ctx = { ...base, openBoard: { id: "b1", name: "S" }, lists: [{ id: "l1", title: "To Do" }] };
    expect(buildCommands(ctx, "x".repeat(201)).some((c) => c.section === "Create")).toBe(false);
    expect(buildCommands(ctx, "x".repeat(200)).some((c) => c.section === "Create")).toBe(true);
    buildCommands(base, "").find((c) => c.id === "board:b2")!.run();
    expect(actions.goToBoard).toHaveBeenCalledWith("b2");
  });
});
