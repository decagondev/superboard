import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ListView } from "./ListView";
import { groupIntoSections } from "../lib/view";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";

const task = (id: string, over: Partial<TaskItem> = {}): TaskItem => ({
  id,
  boardId: "b",
  listId: "todo",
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

const lists = [
  { id: "todo", title: "To Do", position: 1024 },
  { id: "done", title: "Done", position: 2048 },
];
const labels = [{ id: "l1", boardId: "b", name: "Bug", color: "#ef4444" }];
const members = [{ userId: "u1", name: "Ada Lovelace", email: "ada@example.com" }];

const tasks: TaskItem[] = [
  task("Fix login", { priority: "urgent", labelIds: ["l1"], assigneeId: "u1", dueDate: "2026-12-24T00:00:00.000Z", position: 1024 }),
  task("Write docs", { position: 2048, isCompleted: true }),
  task("Ship it", { listId: "done", position: 1024 }),
  task("sub step", { parentTaskId: "Fix login", position: 1024 }),
];

function render(extra: Partial<Parameters<typeof ListView>[0]> = {}) {
  const top = tasks.filter((t) => !t.parentTaskId);
  return renderToStaticMarkup(
    <ListView
      sections={groupIntoSections(lists, top)}
      allTasks={tasks}
      labels={labels}
      members={members}
      filtered={false}
      onOpenTask={() => {}}
      onUpdateTask={() => {}}
      onSetLabels={() => {}}
      onAddTask={() => {}}
      {...extra}
    />
  );
}

describe("ListView (S19)", () => {
  it("renders the five columns and one collapsible section per list with done/total counts", () => {
    const html = render();
    for (const header of ["Title", "Assignee", "Due date", "Priority", "Labels"]) {
      expect(html).toContain(`>${header}</div>`);
    }
    expect(html.match(/data-testid="list-section"/g)).toHaveLength(2);
    expect(html).toContain("1/2"); // To Do: one of two done
    expect(html).toContain("0/1"); // Done section
    expect(html).toContain('aria-expanded="true"');
  });

  it("renders cell values: assignee avatar, due date, priority, label pill and subtask progress", () => {
    const html = render();
    expect(html).toContain("Fix login");
    expect(html).toContain("AL"); // Ada's initials
    expect(html).toContain('value="2026-12-24"');
    expect(html).toContain('data-testid="label-pill"');
    expect(html).toContain("☑ 0/1"); // subtask progress, subtask itself is not a row
    expect(html.match(/data-testid="list-row"/g)).toHaveLength(3);
    expect(html).not.toContain(">sub step<");
  });

  it("hides the rows of collapsed sections but keeps their header", () => {
    const html = render({ initialCollapsed: ["todo"] });
    expect(html).toContain("To Do");
    expect(html).not.toContain("Fix login");
    expect(html).toContain("Ship it"); // other section unaffected
    expect(html).toContain('aria-expanded="false"');
    expect(html.match(/data-testid="list-row"/g)).toHaveLength(1);
  });

  it("shows empty and filtered-empty hints and escapes hostile titles", () => {
    const empty = renderToStaticMarkup(
      <ListView
        sections={groupIntoSections(lists, [])}
        allTasks={[]}
        labels={[]}
        members={[]}
        filtered={true}
        onOpenTask={() => {}}
        onUpdateTask={() => {}}
        onSetLabels={() => {}}
        onAddTask={() => {}}
      />
    );
    expect(empty).toContain("No matching cards");

    const hostile = render({
      sections: groupIntoSections(lists, [task("<img src=x onerror=alert(1)>", { title: "<img src=x onerror=alert(1)>" })]),
    });
    expect(hostile).not.toContain("<img");
    expect(hostile).toContain("&lt;img");
  });
});
