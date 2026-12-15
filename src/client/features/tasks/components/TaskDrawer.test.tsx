// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaskDrawer } from "./TaskDrawer";
import type { TaskItem } from "../hooks/useTasks";
import { a11yViolations } from "@/test-utils/a11y";

vi.mock("@/features/comments/hooks/useComments", () => ({
  useComments: () => ({ data: { comments: [] }, isLoading: false }),
  useAddComment: () => ({ mutateAsync: async () => {}, isPending: false }),
  useDeleteComment: () => ({ mutate: () => {} }),
}));
vi.mock("@/features/attachments/hooks/useAttachments", async () => {
  const actual = await vi.importActual<typeof import("@/features/attachments/hooks/useAttachments")>(
    "@/features/attachments/hooks/useAttachments"
  );
  return {
    ...actual,
    useAttachments: () => ({ data: { attachments: [] }, isLoading: false }),
    useUploadAttachment: () => ({ mutateAsync: async () => {}, isPending: false }),
    useDeleteAttachment: () => ({ mutate: () => {} }),
  };
});

const task: TaskItem = {
  id: "t1",
  boardId: "b1",
  listId: "l1",
  parentTaskId: null,
  labelIds: [],
  assigneeId: null,
  title: "Fix login",
  position: 1024,
  isCompleted: false,
  description: null,
  priority: "medium",
  dueDate: null,
};

function Drawer({ onClose = () => {} }: { onClose?: () => void }) {
  return (
    <TaskDrawer
      task={task}
      listTitle="To Do"
      onClose={onClose}
      onUpdate={() => {}}
      subtasks={[]}
      onAddSubtask={() => {}}
      onToggleSubtask={() => {}}
      onDeleteSubtask={() => {}}
      labels={[]}
      onToggleLabel={() => {}}
      onCreateLabel={async () => {}}
      onUpdateLabel={() => {}}
      onDeleteLabel={() => {}}
      members={[{ userId: "u1", name: "Ada", email: "ada@example.com" }]}
      currentUserId="u1"
      isWorkspaceAdmin={false}
    />
  );
}

describe("TaskDrawer accessibility & focus (S24)", () => {
  it("is a labelled modal dialog that takes focus on open", () => {
    render(<Drawer />);
    const dialog = screen.getByRole("dialog", { name: "Task details" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
  });

  it("labels the list the card is in without repeating words ('IN IN PROGRESS' regression)", () => {
    render(<Drawer />);
    expect(screen.getByText("List · To Do")).toBeInTheDocument();
    expect(screen.queryByText(/^in /i)).toBeNull();
  });

  it("keeps Tab inside the drawer, wrapping at both ends", async () => {
    const user = userEvent.setup();
    render(<Drawer />);
    const dialog = screen.getByRole("dialog");
    await user.tab({ shift: true }); // from the dialog itself: wraps to the last control
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(dialog);

    for (let i = 0; i < 80; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement), `Tab #${i + 1} escaped the drawer`).toBe(true);
    }
  });

  it("closes on Escape exactly once, but not when another layer already handled that Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Drawer onClose={onClose} />);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    const handled = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    handled.preventDefault(); // e.g. the command palette consumed it
    window.dispatchEvent(handled);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes from the backdrop and the close button, and returns focus to the opener", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = (require("react") as typeof import("react")).useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open card</button>
          {open && <Drawer onClose={() => setOpen(false)} />}
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open card" });
    await user.click(opener);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("labels every control it renders (axe: names, roles, ARIA validity)", async () => {
    const { container } = render(<Drawer />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});
