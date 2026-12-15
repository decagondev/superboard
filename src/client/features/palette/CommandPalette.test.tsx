// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandPalette } from "./CommandPalette";
import type { PaletteContext } from "./commands";
import { a11yViolations } from "@/test-utils/a11y";

function makeContext(over: Partial<PaletteContext> = {}) {
  const actions = {
    goToBoard: vi.fn(),
    goToBoards: vi.fn(),
    goToMyTasks: vi.fn(),
    setView: vi.fn(),
    clearFilters: vi.fn(),
    createTask: vi.fn(),
  };
  const context: PaletteContext = {
    boards: [
      { id: "b1", name: "Sprint" },
      { id: "b2", name: "Roadmap" },
    ],
    openBoard: null,
    lists: [],
    view: "board",
    actions,
    ...over,
  };
  return { context, actions };
}

describe("CommandPalette (S24)", () => {
  it("renders nothing while closed", () => {
    const { context } = makeContext();
    const { container } = render(<CommandPalette open={false} onClose={() => {}} context={context} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens as a modal dialog with a focused combobox over a listbox", () => {
    const { context } = makeContext();
    render(<CommandPalette open onClose={() => {}} context={context} />);
    expect(screen.getByRole("dialog", { name: "Command palette" })).toHaveAttribute("aria-modal", "true");
    const input = screen.getByRole("combobox", { name: "Search commands" });
    expect(input).toHaveFocus();
    expect(screen.getByRole("listbox", { name: "Commands" })).toBeInTheDocument();
    expect(screen.getAllByRole("option").length).toBeGreaterThanOrEqual(4);
  });

  it("filters as you type and says so for assistive tech", async () => {
    const user = userEvent.setup();
    const { context } = makeContext();
    render(<CommandPalette open onClose={() => {}} context={context} />);
    await user.type(screen.getByRole("combobox"), "road");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("Go to board: Roadmap")]);
    expect(screen.getByRole("status")).toHaveTextContent("1 result");
    await user.clear(screen.getByRole("combobox"));
    await user.type(screen.getByRole("combobox"), "zzzz");
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No matching commands.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No results");
  });

  it("moves the active option with arrow keys (wrapping) and keeps aria-activedescendant in sync", async () => {
    const user = userEvent.setup();
    const { context } = makeContext();
    render(<CommandPalette open onClose={() => {}} context={context} />);
    const input = screen.getByRole("combobox");
    const options = () => screen.getAllByRole("option");
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", options()[0].id);

    await user.keyboard("{ArrowDown}");
    expect(options()[1]).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", options()[1].id);

    await user.keyboard("{ArrowUp}{ArrowUp}"); // wraps to the last option
    expect(options().at(-1)).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(options()[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(options().at(-1)).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveFocus(); // focus never leaves the input
  });

  it("Enter runs the active command and closes; clicking runs and closes too", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { context, actions } = makeContext();
    const { unmount } = render(<CommandPalette open onClose={onClose} context={context} />);
    await user.keyboard("{Enter}");
    expect(actions.goToMyTasks).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    const second = makeContext();
    render(<CommandPalette open onClose={onClose} context={second.context} />);
    await user.click(screen.getByRole("option", { name: /Go to board: Roadmap/ }));
    expect(second.actions.goToBoard).toHaveBeenCalledWith("b2");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("Escape and a backdrop click close without running anything; Tab is trapped", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { context, actions } = makeContext();
    render(<CommandPalette open onClose={onClose} context={context} />);
    await user.keyboard("{Tab}");
    expect(screen.getByRole("combobox")).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(Object.values(actions).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it("inside a board, typing a title offers 'add card' for each list and creates it with the typed title", async () => {
    const user = userEvent.setup();
    const { context, actions } = makeContext({
      openBoard: { id: "b1", name: "Sprint" },
      lists: [
        { id: "l1", title: "To Do" },
        { id: "l2", title: "Done" },
      ],
    });
    render(<CommandPalette open onClose={() => {}} context={context} />);
    await user.type(screen.getByRole("combobox"), "Buy milk");
    const adds = screen.getAllByRole("option").filter((o) => o.textContent?.includes("Add card"));
    expect(adds).toHaveLength(2);
    expect(within(adds[0]).getByText(/Buy milk.*To Do/)).toBeInTheDocument();
    await user.click(adds[1]);
    expect(actions.createTask).toHaveBeenCalledWith("l2", "Buy milk");
  });

  it("returns focus to the element that had it before opening", async () => {
    const { context } = makeContext();
    function Harness({ open }: { open: boolean }) {
      return (
        <>
          <button>Before</button>
          <CommandPalette open={open} onClose={() => {}} context={context} />
        </>
      );
    }
    const { rerender } = render(<Harness open={false} />);
    screen.getByRole("button", { name: "Before" }).focus();
    rerender(<Harness open />);
    expect(screen.getByRole("combobox")).toHaveFocus();
    rerender(<Harness open={false} />);
    expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
  });

  it("has no accessibility violations (axe)", async () => {
    const { context } = makeContext({ openBoard: { id: "b1", name: "S" }, lists: [{ id: "l1", title: "To Do" }] });
    const { container } = render(<CommandPalette open onClose={() => {}} context={context} />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});
