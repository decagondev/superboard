import { describe, expect, it } from "vitest";
import {
  countActiveFilters,
  EMPTY_FILTERS,
  filterTasks,
  filtersToParams,
  hasActiveFilters,
  parseFilters,
  type TaskFilters,
} from "./filter";
import type { TaskItem } from "../hooks/useTasks";

const t = (id: string, over: Partial<TaskItem> = {}): TaskItem => ({
  id,
  boardId: "b",
  listId: "l1",
  parentTaskId: null,
  labelIds: [],
  assigneeId: null,
  title: id,
  position: 1024,
  isCompleted: false,
  description: null,
  priority: "medium",
  dueDate: null,
  ...over,
});

const tasks: TaskItem[] = [
  t("Fix login bug", { priority: "urgent", labelIds: ["bug"], assigneeId: "ada", description: "Users get a 500 on SSO" }),
  t("Write docs", { priority: "low", labelIds: ["docs"], assigneeId: "grace" }),
  t("Refactor auth", { priority: "high", labelIds: ["bug", "tech-debt"], assigneeId: "ada" }),
  t("Plan sprint", { priority: "medium" }),
  t("sub: check SSO config", { parentTaskId: "Plan sprint", title: "check SSO config" }),
];
const ids = (r: TaskItem[]) => r.map((x) => x.id);
const run = (f: Partial<TaskFilters>, me: string | null = "ada", known?: string[]) =>
  ids(filterTasks(tasks, { ...EMPTY_FILTERS, ...f }, { currentUserId: me, knownLabelIds: known ? new Set(known) : undefined }));

describe("task filters (S18 unit)", () => {
  it("returns all top-level cards when nothing is active (subtasks never appear)", () => {
    expect(run({})).toEqual(["Fix login bug", "Write docs", "Refactor auth", "Plan sprint"]);
  });

  it("searches case-insensitively across title and description with AND terms", () => {
    expect(run({ q: "LOGIN" })).toEqual(["Fix login bug"]);
    expect(run({ q: "sso" })).toEqual(["Fix login bug", "Plan sprint"]); // description + subtask title
    expect(run({ q: "fix 500" })).toEqual(["Fix login bug"]); // terms from title and description
    expect(run({ q: "fix docs" })).toEqual([]);
    expect(run({ q: "   " })).toHaveLength(4);
  });

  it("filters by assignee: a user, me, unassigned", () => {
    expect(run({ assignee: "ada" })).toEqual(["Fix login bug", "Refactor auth"]);
    expect(run({ assignee: "me" }, "grace")).toEqual(["Write docs"]);
    expect(run({ assignee: "me" }, null)).toEqual([]);
    expect(run({ assignee: "unassigned" })).toEqual(["Plan sprint"]);
  });

  it("filters by any-of labels and any-of priorities", () => {
    expect(run({ labels: ["bug"] })).toEqual(["Fix login bug", "Refactor auth"]);
    expect(run({ labels: ["docs", "tech-debt"] })).toEqual(["Write docs", "Refactor auth"]);
    expect(run({ priorities: ["urgent", "low"] })).toEqual(["Fix login bug", "Write docs"]);
  });

  it("combines assignee + label + priority + text with AND across categories", () => {
    expect(run({ assignee: "ada", labels: ["bug"], priorities: ["high"], q: "auth" })).toEqual(["Refactor auth"]);
    expect(run({ assignee: "ada", labels: ["bug"], priorities: ["low"] })).toEqual([]);
    expect(run({ assignee: "grace", labels: ["bug"] })).toEqual([]);
  });

  it("ignores stale label ids that no longer exist instead of hiding everything", () => {
    expect(run({ labels: ["deleted-label"] }, "ada", ["bug", "docs"])).toHaveLength(4);
    expect(run({ labels: ["deleted-label", "docs"] }, "ada", ["bug", "docs"])).toEqual(["Write docs"]);
  });
});

describe("filter URL (de)serialisation (S18 unit)", () => {
  it("round-trips every filter through the query string", () => {
    const f: TaskFilters = { q: "fix bug", assignee: "me", labels: ["a", "b"], priorities: ["high", "urgent"] };
    const params = filtersToParams(f);
    const search = "?board=B1&" + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null) as [string, string][]).toString();
    expect(parseFilters(search)).toEqual(f);
  });

  it("drops invalid priorities and duplicates, and treats empty input as no filters", () => {
    expect(parseFilters("?priority=high,bogus,high,urgent").priorities).toEqual(["high", "urgent"]);
    expect(parseFilters("?labels=a,,a, b ").labels).toEqual(["a", "b"]);
    expect(parseFilters("")).toEqual(EMPTY_FILTERS);
    expect(parseFilters("?assignee=%20")).toEqual(EMPTY_FILTERS);
  });

  it("serialises empty filters to null so params are removed", () => {
    expect(filtersToParams(EMPTY_FILTERS)).toEqual({ q: null, assignee: null, labels: null, priority: null });
    expect(filtersToParams({ ...EMPTY_FILTERS, q: "   " }).q).toBeNull();
  });

  it("counts active categories", () => {
    expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
    expect(countActiveFilters({ q: "x", assignee: "me", labels: ["a", "b"], priorities: [] })).toBe(3);
  });
});
