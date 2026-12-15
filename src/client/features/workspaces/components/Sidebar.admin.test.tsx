// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sidebar } from "./Sidebar";

vi.mock("../hooks/useWorkspaces", () => ({
  useCreateWorkspace: () => ({ mutateAsync: async () => ({ workspace: { id: "x" } }), isPending: false }),
}));

const base = { workspaces: [{ id: "w1", name: "Mine", role: "admin" as const }], activeWorkspaceId: "w1", onSelectWorkspace: () => undefined };

describe("Sidebar: the Administration link (S39)", () => {
  it("is not there for a normal user (no handler is passed)", () => {
    render(<Sidebar {...base} onOpenMyTasks={() => undefined} />);
    expect(screen.queryByRole("button", { name: "Administration" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "My Tasks" })).toBeInTheDocument();
  });

  it("is there for an admin, calls its handler and marks itself as the current page when active", async () => {
    const onOpenAdmin = vi.fn();
    const { rerender } = render(<Sidebar {...base} onOpenAdmin={onOpenAdmin} />);
    const link = screen.getByRole("button", { name: "Administration" });
    expect(link).not.toHaveAttribute("aria-current");
    await userEvent.click(link);
    expect(onOpenAdmin).toHaveBeenCalledTimes(1);
    rerender(<Sidebar {...base} onOpenAdmin={onOpenAdmin} adminActive />);
    expect(screen.getByRole("button", { name: "Administration" })).toHaveAttribute("aria-current", "page");
  });
});
