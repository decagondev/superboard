// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { a11yViolations } from "./test-utils/a11y";
import { FilterBar } from "@/features/tasks/components/FilterBar";
import { InboxList } from "@/features/inbox/components/InboxList";
import { ListView } from "@/features/lists/components/ListView";
import { CalendarView } from "@/features/calendar/components/CalendarView";
import { AttachmentList } from "@/features/attachments/components/AttachmentList";
import { CommentThread } from "@/features/comments/components/CommentThread";
import { LabelPicker } from "@/features/labels/components/LabelPicker";
import { LiveBadge } from "@/features/realtime/LiveBadge";
import { Sidebar } from "@/features/workspaces/components/Sidebar";
import { TaskCard, TaskCardOverlay } from "@/features/tasks/components/TaskCard";
import { ListColumn } from "@/features/lists/components/ListColumn";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { groupIntoSections } from "@/features/lists/lib/view";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";

vi.mock("@/features/workspaces/hooks/useWorkspaces", () => ({
  useCreateWorkspace: () => ({ mutateAsync: async () => ({ workspace: { id: "x" } }), isPending: false }),
}));

const task = (id: string, over: Partial<TaskItem> = {}): TaskItem => ({
  id,
  boardId: "b",
  listId: "l1",
  parentTaskId: null,
  labelIds: ["lab1"],
  assigneeId: "u1",
  title: id,
  position: 1024,
  isCompleted: false,
  description: "desc",
  priority: "high",
  dueDate: "2026-12-24T00:00:00.000Z",
  ...over,
});
const labels = [{ id: "lab1", boardId: "b", name: "Bug", color: "#ef4444" }];
const members = [{ userId: "u1", name: "Ada Lovelace", email: "ada@example.com" }];
const tasks = [task("Fix login"), task("Write docs", { isCompleted: true, assigneeId: null, labelIds: [] })];
const lists = [{ id: "l1", title: "To Do", position: 1024 }];

async function audit(ui: React.ReactElement) {
  const client = new QueryClient();
  const { container } = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return a11yViolations(container);
}

describe("accessibility audit (axe, S24)", () => {
  it("FilterBar", async () => {
    expect(
      await audit(
        <FilterBar
          filters={{ q: "x", assignee: "me", labels: ["lab1"], priorities: ["high"] }}
          onChange={() => {}}
          onClear={() => {}}
          members={members}
          labels={labels}
          visibleCount={1}
          totalCount={2}
        />
      )
    ).toEqual([]);
  });

  it("InboxList", async () => {
    const item = { id: "t1", boardId: "b", listId: "l", title: "Task", priority: "urgent" as const, dueDate: "2026-12-01T00:00:00.000Z", isCompleted: false, boardName: "Board", boardColor: "#3b82f6", workspaceId: "w", workspaceName: "W", listTitle: "Doing" };
    expect(await audit(<InboxList data={{ today: "2026-12-14", total: 1, groups: { overdue: [item], today: [], upcoming: [], noDate: [] } }} onOpen={() => {}} />)).toEqual([]);
  });

  it("ListView", async () => {
    expect(
      await audit(
        <ListView
          sections={groupIntoSections(lists, tasks)}
          allTasks={tasks}
          labels={labels}
          members={members}
          filtered={false}
          onOpenTask={() => {}}
          onUpdateTask={() => {}}
          onSetLabels={() => {}}
          onAddTask={() => {}}
        />
      )
    ).toEqual([]);
  });

  it("CalendarView", async () => {
    expect(
      await audit(
        <CalendarView tasks={tasks} month={{ year: 2026, month: 11 }} onMonthChange={() => {}} onOpenTask={() => {}} onSetDueDate={() => {}} todayKey="2026-12-14" />
      )
    ).toEqual([]);
  });

  it("AttachmentList, CommentThread, LabelPicker, LiveBadge, drag overlay card", async () => {
    expect(
      await audit(
        <AttachmentList
          taskId="t"
          attachments={[{ id: "a", taskId: "t", fileName: "pic.png", contentType: "image/png", size: 100, createdAt: new Date().toISOString(), uploaderId: "u1", uploaderName: "Ada" }]}
          currentUserId="u1"
          isWorkspaceAdmin={false}
          onUpload={() => {}}
          onDelete={() => {}}
        />
      )
    ).toEqual([]);
    expect(
      await audit(
        <CommentThread
          comments={[{ id: "c", taskId: "t", body: "hi", createdAt: new Date().toISOString(), authorId: "u1", authorName: "Ada" }]}
          currentUserId="u1"
          onAdd={() => {}}
          onDelete={() => {}}
        />
      )
    ).toEqual([]);
    expect(await audit(<LabelPicker labels={labels} selectedIds={["lab1"]} onToggle={() => {}} onCreate={async () => {}} onUpdate={() => {}} onDelete={() => {}} />)).toEqual([]);
    expect(await audit(<LiveBadge status="open" online={2} />)).toEqual([]);
    expect(await audit(<TaskCardOverlay task={tasks[0]} />)).toEqual([]);
  });

  it("Sidebar", async () => {
    expect(
      await audit(
        <Sidebar
          workspaces={[{ id: "w", name: "Acme", role: "admin" }]}
          activeWorkspaceId="w"
          onSelectWorkspace={() => {}}
          favoriteBoards={[{ id: "b", name: "Board", color: "#3b82f6" }]}
          onOpenMyTasks={() => {}}
        />
      )
    ).toEqual([]);
  });

  it("sortable TaskCard and ListColumn inside a DndContext (keyboard-drag semantics)", async () => {
    expect(
      await audit(
        <DndContext>
          <SortableContext items={["Fix login"]}>
            <TaskCard task={tasks[0]} onToggle={() => {}} onDelete={() => {}} onOpen={() => {}} labels={labels} assignee={{ userId: "u1", name: "Ada Lovelace" }} progress={{ done: 1, total: 2 }} />
          </SortableContext>
        </DndContext>
      )
    ).toEqual([]);
    expect(
      await audit(
        <DndContext>
          <SortableContext items={["col:l1"]}>
            <ListColumn
              list={{ id: "l1", title: "To Do" }}
              tasks={tasks}
              onRename={() => {}}
              onDelete={() => {}}
              onAddTask={() => {}}
              onToggleTask={() => {}}
              onDeleteTask={() => {}}
              onOpenTask={() => {}}
              getProgress={() => ({ done: 0, total: 0 })}
              getLabels={() => labels}
              getAssignee={() => null}
            />
          </SortableContext>
        </DndContext>
      )
    ).toEqual([]);
  });
});
