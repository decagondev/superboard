// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandPaletteHost, OPEN_PALETTE_EVENT } from "./CommandPaletteHost";
import { clearToasts, getToasts } from "@/lib/toast";

const mutate = vi.fn();
vi.mock("@/features/lists/hooks/useLists", () => ({
  useLists: (boardId: string | null) => ({
    data: boardId ? { lists: [{ id: "l1", boardId, title: "To Do", position: 1024 }, { id: "l2", boardId, title: "Done", position: 2048 }] } : undefined,
  }),
}));
vi.mock("@/features/tasks/hooks/useTasks", async () => {
  const actual = await vi.importActual<typeof import("@/features/tasks/hooks/useTasks")>("@/features/tasks/hooks/useTasks");
  return {
    ...actual,
    useTasks: () => ({ data: { tasks: [] } }),
    useCreateTask: () => ({ mutate }),
  };
});

const handlers = () => ({
  onGoToBoard: vi.fn(),
  onGoToBoards: vi.fn(),
  onGoToMyTasks: vi.fn(),
  onClearFilters: vi.fn(),
});
const boards = [{ id: "b1", name: "Sprint" }];

afterEach(() => {
  clearToasts();
  mutate.mockClear();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("CommandPaletteHost (S24)", () => {
  it("Ctrl+K opens the palette and toggles it closed again", async () => {
    const user = userEvent.setup();
    render(<CommandPaletteHost boards={boards} openBoard={null} {...handlers()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Ctrl+K opens even while typing in another input, and the header event opens it too", async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Some field" />
        <CommandPaletteHost boards={boards} openBoard={null} {...handlers()} />
      </>
    );
    await user.click(screen.getByLabelText("Some field"));
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("navigation commands call back into the app", async () => {
    const user = userEvent.setup();
    const h = handlers();
    render(<CommandPaletteHost boards={boards} openBoard={null} {...h} />);
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "sprint");
    await user.keyboard("{Enter}");
    expect(h.onGoToBoard).toHaveBeenCalledWith("b1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("N focuses the first card composer on screen", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>Somewhere</button>
        <input aria-label="New card title" />
        <input aria-label="New card title" />
        <CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />
      </>
    );
    await user.click(screen.getByRole("button", { name: "Somewhere" }));
    await user.keyboard("n");
    expect(screen.getAllByLabelText("New card title")[0]).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("N with no composer visible (e.g. calendar view) opens the palette so a title can be typed", async () => {
    const user = userEvent.setup();
    render(<CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />);
    await user.keyboard("n");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("N is ignored while typing, when no board is open, and while a modal dialog is open", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <>
        <input aria-label="Notes" />
        <textarea aria-label="Description" />
        <CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />
      </>
    );
    await user.click(screen.getByLabelText("Notes"));
    await user.keyboard("nnn");
    expect(screen.getByLabelText("Notes")).toHaveValue("nnn"); // typed normally
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByLabelText("Description"));
    await user.keyboard("n");
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <>
        <button>Outside</button>
        <CommandPaletteHost boards={boards} openBoard={null} {...handlers()} />
      </>
    );
    await user.click(screen.getByRole("button", { name: "Outside" }));
    await user.keyboard("n");
    expect(screen.queryByRole("dialog")).toBeNull(); // no board: nothing to add to

    rerender(
      <>
        <div role="dialog" aria-modal="true" aria-label="Task details">
          <button>Inside drawer</button>
        </div>
        <CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />
      </>
    );
    await user.click(screen.getByRole("button", { name: "Inside drawer" }));
    await user.keyboard("n");
    expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull();
  });

  it("creates a card from the palette with the typed title and confirms with a success toast", async () => {
    const user = userEvent.setup();
    render(<CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />);
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "Write release notes");
    await user.click(screen.getByRole("option", { name: /Add card "Write release notes" to Done/ }));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toMatchObject({ boardId: "b1", listId: "l2", title: "Write release notes", parentTaskId: null });
    expect(getToasts()).toEqual([expect.objectContaining({ kind: "success", message: 'Added "Write release notes" to Done' })]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("switches the view through the URL (?view=) and omits the current view from the list", async () => {
    const user = userEvent.setup();
    render(<CommandPaletteHost boards={boards} openBoard={{ id: "b1", name: "Sprint" }} {...handlers()} />);
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "calendar");
    await user.keyboard("{Enter}");
    expect(new URL(window.location.href).searchParams.get("view")).toBe("calendar");

    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox"), "view");
    expect(screen.queryByRole("option", { name: /Switch to Calendar view/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: /Switch to Board view/ }));
    expect(new URL(window.location.href).searchParams.has("view")).toBe(false);
  });
});
