// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { a11yViolations } from "@/test-utils/a11y";
import { clearToasts, getToasts } from "@/lib/toast";
import { Modal } from "@/components/Modal";
import { AdminApiError } from "./hooks";
import { generatePassword } from "./generatePassword";
import { UsersPanel } from "./UsersPanel";
import { UserFormDialog, type AdminUser } from "./UserFormDialog";
import { ResetPasswordDialog } from "./ResetPasswordDialog";
import { DeleteUserDialog } from "./DeleteUserDialog";
import { SettingsPanel } from "./SettingsPanel";
import { AuditPanel, describeDetails } from "./AuditPanel";
import { OverviewPanel } from "./OverviewPanel";
import { AdminDashboard, NotAuthorized } from "./AdminDashboard";

// ---- the data layer, mocked: components are tested here, the API is covered by the worker tests ----
const state = {
  users: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown, isFetching: false },
  impact: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  settings: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  audit: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  overview: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  usersCalls: [] as unknown[],
  auditCalls: [] as unknown[],
};
const mutations = {
  create: vi.fn(),
  update: vi.fn(),
  setDisabled: vi.fn(),
  reset: vi.fn(),
  del: vi.fn(),
  settings: vi.fn(),
};

vi.mock("./hooks", async () => {
  const actual = await vi.importActual<typeof import("./hooks")>("./hooks");
  return {
    ...actual,
    useAdminUsers: (f: unknown) => (state.usersCalls.push(f), state.users),
    useUserImpact: () => state.impact,
    useAdminSettings: () => state.settings,
    useAdminAudit: (offset: number) => (state.auditCalls.push(offset), state.audit),
    useAdminOverview: () => state.overview,
    useCreateUser: () => ({ mutateAsync: mutations.create, isPending: false }),
    useUpdateUser: () => ({ mutateAsync: mutations.update, isPending: false }),
    useSetDisabled: () => ({ mutateAsync: mutations.setDisabled, isPending: false }),
    useResetPassword: () => ({ mutateAsync: mutations.reset, isPending: false }),
    useDeleteUser: () => ({ mutateAsync: mutations.del, isPending: false }),
    useUpdateSettings: () => ({ mutateAsync: mutations.settings, isPending: false }),
  };
});

const ada: AdminUser = { id: "u1", name: "Ada Lovelace", email: "ada@example.com", role: "admin", disabled: false, workspaceCount: 1, createdAt: "2026-12-01T10:00:00.000Z" };
const grace: AdminUser = { id: "u2", name: "Grace Hopper", email: "grace@example.com", role: "user", disabled: false, workspaceCount: 2, createdAt: "2026-12-02T10:00:00.000Z" };
const linus: AdminUser = { id: "u3", name: "Linus T", email: "linus@example.com", role: "user", disabled: true, workspaceCount: 1, createdAt: "2026-12-03T10:00:00.000Z" };

beforeEach(() => {
  Object.assign(state.users, { data: { users: [ada, grace, linus], total: 60 }, isLoading: false, isError: false, error: null, isFetching: false });
  Object.assign(state.impact, { data: undefined, isLoading: false, isError: false, error: null });
  Object.assign(state.settings, { data: { settings: { signupEnabled: true }, meta: {} }, isLoading: false, isError: false, error: null });
  Object.assign(state.audit, { data: { entries: [], total: 0 }, isLoading: false, isError: false, error: null });
  Object.assign(state.overview, { data: undefined, isLoading: false, isError: false, error: null });
  state.usersCalls.length = 0;
  state.auditCalls.length = 0;
  for (const fn of Object.values(mutations)) fn.mockReset().mockResolvedValue({});
  clearToasts();
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("generatePassword", () => {
  it("makes passwords of the requested length from characters with no look-alikes", () => {
    for (const n of [8, 16, 40]) {
      const p = generatePassword(n);
      expect(p).toHaveLength(n);
      expect(p).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789]+$/);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });
  it("is different every time (the real generator is used)", () => {
    expect(new Set(Array.from({ length: 30 }, () => generatePassword())).size).toBe(30);
  });
  it("rejects bytes that would make some characters likelier (no modulo bias) and keeps asking until it has enough", () => {
    let calls = 0;
    const out = generatePassword(4, (a) => {
      calls++;
      a.fill(calls === 1 ? 255 : 0); // first batch is all above the unbiased limit, so all rejected
      return a;
    });
    expect(out).toBe("AAAA");
    expect(calls).toBe(2);
  });
});

describe("Modal", () => {
  it("is a labelled modal dialog that closes on Escape and on the backdrop, and returns focus to the opener", async () => {
    const onClose = vi.fn();
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(
      <Modal title="Hello" onClose={onClose}>
        <button>Inside</button>
      </Modal>
    );
    const dialog = screen.getByRole("dialog", { name: "Hello" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close dialog", hidden: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
  it("keeps Tab inside the dialog", async () => {
    render(
      <Modal title="T" onClose={() => undefined}>
        <button>First</button>
        <button>Last</button>
      </Modal>
    );
    screen.getByRole("button", { name: "Last" }).focus();
    await userEvent.tab();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  });
  it("ignores an Escape another layer already handled", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        x
      </Modal>
    );
    const e = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    e.preventDefault();
    document.dispatchEvent(e);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("UsersPanel", () => {
  it("lists users with role, status, workspace count and marks the signed-in admin", () => {
    render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("(you)")).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /Linus T/ });
    expect(within(row).getByText("Disabled")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Enable Linus T" })).toBeInTheDocument();
    expect(screen.getByText("Showing 1–25 of 60")).toBeInTheDocument(); // a page is up to 25 users
  });

  it("will not let you disable or delete yourself, and says why", () => {
    render(<UsersPanel currentUserId="u1" />);
    const del = screen.getByRole("button", { name: "Delete Ada Lovelace" });
    expect(screen.getByRole("button", { name: "Disable Ada Lovelace" })).toBeDisabled();
    expect(del).toBeDisabled();
    expect(del).toHaveAttribute("title", "You cannot delete your own account");
    expect(screen.getByRole("button", { name: "Delete Grace Hopper" })).toBeEnabled();
  });

  it("searches as you type (debounced, back to the first page) and filters by role and status", async () => {
    render(<UsersPanel currentUserId="u1" />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search users" }), "gra");
    await waitFor(() => expect(state.usersCalls.at(-1)).toMatchObject({ q: "gra", offset: 0 }), { timeout: 2000 });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Filter by role" }), "admin");
    expect(state.usersCalls.at(-1)).toMatchObject({ role: "admin", q: "gra" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Filter by status" }), "disabled");
    expect(state.usersCalls.at(-1)).toMatchObject({ status: "disabled", role: "admin" });
  });

  it("pages forward and back, disabling the ends", async () => {
    render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(state.usersCalls.at(-1)).toMatchObject({ offset: 25 });
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(state.usersCalls.at(-1)).toMatchObject({ offset: 0 });
  });

  it("has no Next button enabled on the last page", () => {
    Object.assign(state.users, { data: { users: [ada], total: 1 } });
    render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("disables a user, confirming with a toast", async () => {
    render(<UsersPanel currentUserId="u1" />);
    await userEvent.click(screen.getByRole("button", { name: "Disable Grace Hopper" }));
    expect(mutations.setDisabled).toHaveBeenCalledWith({ id: "u2", disabled: true });
    await waitFor(() => expect(getToasts().some((t) => t.message.includes("Grace Hopper is disabled"))).toBe(true));
  });

  it("enables a user, and reports the server's refusal instead of failing silently", async () => {
    render(<UsersPanel currentUserId="u1" />);
    mutations.setDisabled.mockRejectedValueOnce(new AdminApiError("Nope, not allowed", "LAST_ADMIN", 409));
    await userEvent.click(screen.getByRole("button", { name: "Enable Linus T" }));
    expect(mutations.setDisabled).toHaveBeenLastCalledWith({ id: "u3", disabled: false });
    await waitFor(() => expect(getToasts().some((t) => t.message === "Nope, not allowed")).toBe(true));
  });

  it("opens the add, edit, reset and delete dialogs", async () => {
    render(<UsersPanel currentUserId="u1" />);
    await userEvent.click(screen.getByRole("button", { name: "Add user" }));
    expect(screen.getByRole("dialog", { name: "Add a user" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Edit Grace Hopper" }));
    expect(screen.getByRole("dialog", { name: "Edit Grace Hopper" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Reset password for Grace Hopper" }));
    expect(screen.getByRole("dialog", { name: "Reset password for Grace Hopper" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Delete Grace Hopper" }));
    expect(screen.getByRole("dialog", { name: "Delete Grace Hopper?" })).toBeInTheDocument();
  });

  it("shows loading, empty and error states", () => {
    Object.assign(state.users, { data: undefined, isLoading: true });
    const loading = render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByText("Loading users...")).toBeInTheDocument();
    loading.unmount();
    Object.assign(state.users, { data: { users: [], total: 0 }, isLoading: false });
    const empty = render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByText("No users match.")).toBeInTheDocument();
    expect(screen.getByText("No users")).toBeInTheDocument();
    empty.unmount();
    Object.assign(state.users, { isError: true, error: new Error("Boom") });
    render(<UsersPanel currentUserId="u1" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Boom");
  });

  it("passes axe, with labelled controls and a captioned table", async () => {
    const { container } = render(<UsersPanel currentUserId="u1" />);
    expect(await a11yViolations(container)).toEqual([]);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});

describe("UserFormDialog", () => {
  it("creates a user: validates, sends the cleaned details, then shows the password to hand over", async () => {
    const onClose = vi.fn();
    render(<UserFormDialog currentUserId="u1" onClose={onClose} />);
    await userEvent.type(screen.getByLabelText("Name"), "New Person");
    await userEvent.type(screen.getByLabelText("Email"), "New@Example.com");
    await userEvent.type(screen.getByLabelText("Initial password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create user" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at least 8 characters");
    expect(mutations.create).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Initial password"));
    await userEvent.type(screen.getByLabelText("Initial password"), "Long-enough-1");
    await userEvent.click(screen.getByRole("button", { name: "Create user" }));
    expect(mutations.create).toHaveBeenCalledWith({ name: "New Person", email: "new@example.com", role: "user", password: "Long-enough-1" });
    expect(await screen.findByTestId("handover-password")).toHaveTextContent("Long-enough-1");
    expect(screen.getByRole("dialog", { name: "User created" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("Generate fills in a strong password and reveals it", async () => {
    render(<UserFormDialog currentUserId="u1" onClose={() => undefined} />);
    const pw = screen.getByLabelText("Initial password");
    expect(pw).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect((pw as HTMLInputElement).value).toHaveLength(16);
    expect(pw).toHaveAttribute("type", "text");
  });

  it("shows the server's reason and stays open when it refuses (duplicate email)", async () => {
    mutations.create.mockRejectedValueOnce(new AdminApiError("A user with that email already exists", "EMAIL_TAKEN", 409));
    render(<UserFormDialog currentUserId="u1" onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("Name"), "Dup");
    await userEvent.type(screen.getByLabelText("Email"), "grace@example.com");
    await userEvent.type(screen.getByLabelText("Initial password"), "Long-enough-1");
    await userEvent.click(screen.getByRole("button", { name: "Create user" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
    expect(screen.getByRole("dialog", { name: "Add a user" })).toBeInTheDocument();
  });

  it("an edit with no changes closes without sending anything", async () => {
    const onClose = vi.fn();
    render(<UserFormDialog user={grace} currentUserId="u1" onClose={onClose} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Grace Hopper");
    expect(screen.queryByLabelText("Initial password")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(mutations.update).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("an edit sends only the fields that changed", async () => {
    const onClose = vi.fn();
    render(<UserFormDialog user={grace} currentUserId="u1" onClose={onClose} />);
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Grace B. Hopper");
    await userEvent.selectOptions(screen.getByLabelText("Role"), "admin");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(mutations.update).toHaveBeenCalledWith({ id: "u2", name: "Grace B. Hopper", role: "admin" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("an admin editing themselves cannot change their own role, and is told why", () => {
    render(<UserFormDialog user={ada} currentUserId="u1" onClose={() => undefined} />);
    expect(screen.getByLabelText("Role")).toBeDisabled();
    expect(screen.getByText(/cannot change your own role/)).toBeInTheDocument();
  });

  it("has labelled fields and passes axe when creating", async () => {
    const { container } = render(<UserFormDialog currentUserId="u1" onClose={() => undefined} />);
    for (const l of ["Name", "Email", "Role", "Initial password"]) expect(screen.getByLabelText(l)).toBeInTheDocument();
    expect(await a11yViolations(container)).toEqual([]);
  });

  it("passes axe when editing", async () => {
    const { container } = render(<UserFormDialog user={grace} currentUserId="u1" onClose={() => undefined} />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("ResetPasswordDialog", () => {
  it("validates, resets, and shows the new password once", async () => {
    render(<ResetPasswordDialog user={grace} onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at least 8 characters");
    await userEvent.clear(screen.getByLabelText("New password"));
    await userEvent.type(screen.getByLabelText("New password"), "Long-enough-2");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(mutations.reset).toHaveBeenCalledWith({ id: "u2", password: "Long-enough-2" });
    expect(await screen.findByTestId("handover-password")).toHaveTextContent("Long-enough-2");
    expect(screen.getByText(/signed out everywhere/)).toBeInTheDocument();
  });
  it("reports a failure and stays on the form", async () => {
    mutations.reset.mockRejectedValueOnce(new AdminApiError("User not found", undefined, 404));
    render(<ResetPasswordDialog user={grace} onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("New password"), "Long-enough-2");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("User not found");
  });
  it("passes axe", async () => {
    const { container } = render(<ResetPasswordDialog user={grace} onClose={() => undefined} />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("DeleteUserDialog", () => {
  const impact = {
    user: grace,
    impact: {
      ownedWorkspaces: [{ id: "w1", name: "Grace's Workspace", otherMembers: 2, boards: 3, tasks: 14 }],
      otherMemberships: 1,
      tasksAssigned: 4,
      commentsAuthored: 1,
      filesUploaded: { count: 2, bytes: 2048 },
      sessions: 1,
    },
  };

  it("lists exactly what would be removed, including who loses access", () => {
    Object.assign(state.impact, { data: impact });
    render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    const list = screen.getByTestId("impact");
    expect(list).toHaveTextContent("1 workspace they own, with everything in it");
    expect(list).toHaveTextContent("Grace's Workspace: 3 boards, 14 tasks");
    expect(list).toHaveTextContent("2 other members who will lose access");
    expect(list).toHaveTextContent("membership of 1 other workspace");
    expect(list).toHaveTextContent("1 comment they wrote");
    expect(list).toHaveTextContent("2 files they uploaded (2.0 KB)");
    expect(list).toHaveTextContent("4 tasks assigned to them become unassigned");
  });

  it("says so plainly when they own nothing", () => {
    Object.assign(state.impact, { data: { user: grace, impact: { ...impact.impact, ownedWorkspaces: [], otherMemberships: 0, tasksAssigned: 0, commentsAuthored: 0, filesUploaded: { count: 0, bytes: 0 } } } });
    render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    expect(screen.getByTestId("impact")).toHaveTextContent("they own no workspaces");
  });

  it("will not delete until the email is typed (any case), then deletes and confirms", async () => {
    Object.assign(state.impact, { data: impact });
    const onClose = vi.fn();
    mutations.del.mockResolvedValue({ deletedUserId: "u2", filesPurged: 2 });
    render(<DeleteUserDialog user={grace} onClose={onClose} />);
    const button = screen.getByRole("button", { name: "Delete permanently" });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Type/), "grace@exam");
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Type/), "PLE.com");
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(mutations.del).toHaveBeenCalledWith({ id: "u2", confirmEmail: "grace@example.com" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(getToasts().some((t) => t.message === "Deleted Grace Hopper and 2 files")).toBe(true);
  });

  it("stays disabled while the impact is still loading, even with the right email typed (never delete blind)", async () => {
    Object.assign(state.impact, { data: undefined, isLoading: true });
    render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking what this would delete");
    await userEvent.type(screen.getByLabelText(/Type/), "grace@example.com");
    expect(screen.getByRole("button", { name: "Delete permanently" })).toBeDisabled();
  });

  it("shows a failure to load the impact, and still will not delete", async () => {
    Object.assign(state.impact, { data: undefined, isLoading: false, isError: true, error: new Error("Nope") });
    render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nope");
    await userEvent.type(screen.getByLabelText(/Type/), "grace@example.com");
    expect(screen.getByRole("button", { name: "Delete permanently" })).toBeDisabled();
  });

  it("shows the server's refusal and keeps the dialog open", async () => {
    Object.assign(state.impact, { data: impact });
    mutations.del.mockRejectedValueOnce(new AdminApiError("That would leave the app with no enabled administrator.", "LAST_ADMIN", 409));
    render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/Type/), "grace@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no enabled administrator");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("passes axe", async () => {
    Object.assign(state.impact, { data: impact });
    const { container } = render(<DeleteUserDialog user={grace} onClose={() => undefined} />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("SettingsPanel", () => {
  it("shows the sign-up switch as a labelled, described switch reflecting the setting", () => {
    render(<SettingsPanel />);
    const sw = screen.getByRole("switch", { name: "Allow public sign-ups" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(sw).toHaveAccessibleDescription(/nobody can create an account/);
    expect(screen.getByTestId("signup-state")).toHaveTextContent("Sign-ups are open");
  });

  it("asks before closing sign-ups, and Keep open changes nothing", async () => {
    render(<SettingsPanel />);
    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("dialog", { name: "Close sign-ups?" })).toBeInTheDocument();
    expect(screen.getByText(/anyone with a valid workspace invitation/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Keep open" }));
    expect(mutations.settings).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes sign-ups on confirmation", async () => {
    render(<SettingsPanel />);
    await userEvent.click(screen.getByRole("switch"));
    await userEvent.click(screen.getByRole("button", { name: "Close sign-ups" }));
    expect(mutations.settings).toHaveBeenCalledWith({ signupEnabled: false });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("re-opens sign-ups with no confirmation", async () => {
    Object.assign(state.settings, { data: { settings: { signupEnabled: false }, meta: {} } });
    render(<SettingsPanel />);
    const sw = screen.getByRole("switch");
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.click(sw);
    expect(mutations.settings).toHaveBeenCalledWith({ signupEnabled: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says who changed it last and when, and reports a failed save", async () => {
    Object.assign(state.settings, { data: { settings: { signupEnabled: false }, meta: { signupEnabled: { updatedAt: new Date().toISOString(), updatedByName: "Ada Lovelace" } } } });
    mutations.settings.mockRejectedValueOnce(new AdminApiError("Boom", undefined, 500));
    render(<SettingsPanel />);
    expect(screen.getByText(/Last changed .* by Ada Lovelace/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(getToasts().some((t) => t.message === "Boom")).toBe(true));
  });

  it("shows loading and error states", () => {
    Object.assign(state.settings, { data: undefined, isLoading: true });
    const loading = render(<SettingsPanel />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    loading.unmount();
    Object.assign(state.settings, { isLoading: false, isError: true, error: new Error("No settings") });
    render(<SettingsPanel />);
    expect(screen.getByRole("alert")).toHaveTextContent("No settings");
  });

  it("passes axe, with the switch and with the confirmation open", async () => {
    const { container } = render(<SettingsPanel />);
    expect(await a11yViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("switch"));
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("AuditPanel", () => {
  const entries = [
    { id: "a1", createdAt: "2026-12-15T10:00:00.000Z", actorId: "u1", actorEmail: "ada@example.com", action: "user.update", targetId: "u2", targetEmail: "grace@example.com", details: { changes: { role: { from: "user", to: "admin" } } } },
    { id: "a2", createdAt: "2026-12-15T09:00:00.000Z", actorId: "u1", actorEmail: "ada@example.com", action: "settings.update", targetId: null, targetEmail: null, details: { changes: { signupEnabled: { from: true, to: false } } } },
    { id: "a3", createdAt: "2026-12-15T08:00:00.000Z", actorId: "u1", actorEmail: "ada@example.com", action: "something.new", targetId: null, targetEmail: null, details: null },
  ];

  it("describes entries in plain language without inventing details", () => {
    expect(describeDetails(null)).toBe("");
    expect(describeDetails({ changes: { role: { from: "user", to: "admin" }, name: { from: "A", to: "B" } } })).toBe("role: user → admin, name: A → B");
    expect(describeDetails({ role: "admin" })).toBe("role admin");
    expect(describeDetails({ workspacesDeleted: ["W1", "W2"], filesPurged: 1 })).toBe("workspaces deleted: W1, W2; 1 file erased");
    expect(describeDetails({ filesPurged: 3 })).toBe("3 files erased");
    expect(describeDetails({})).toBe("");
  });

  it("renders entries with readable actions, an unknown action as-is, and a dash for no account", () => {
    Object.assign(state.audit, { data: { entries, total: 3 } });
    render(<AuditPanel />);
    expect(screen.getByText("Edited a user")).toBeInTheDocument();
    expect(screen.getByText("Changed a setting")).toBeInTheDocument();
    expect(screen.getByText("something.new")).toBeInTheDocument();
    expect(screen.getByText("role: user → admin")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–3 of 3")).toBeInTheDocument();
    expect(screen.getAllByText("–").length).toBe(2);
  });

  it("says so when empty", () => {
    render(<AuditPanel />);
    expect(screen.getByText("Nothing has been logged yet.")).toBeInTheDocument();
  });

  it("pages through the log", async () => {
    Object.assign(state.audit, { data: { entries, total: 60 } });
    render(<AuditPanel />);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(state.auditCalls.at(-1)).toBe(25);
  });

  it("passes axe", async () => {
    Object.assign(state.audit, { data: { entries, total: 3 } });
    const { container } = render(<AuditPanel />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("OverviewPanel", () => {
  const overview = { users: 5, admins: 2, disabled: 1, workspaces: 6, boards: 9, tasks: 120, attachments: 3, attachmentBytes: 1048576 };
  it("shows the headline numbers and the sign-up state, with a way to change it", async () => {
    Object.assign(state.overview, { data: overview });
    const onOpenSettings = vi.fn();
    render(<OverviewPanel onOpenSettings={onOpenSettings} />);
    expect(screen.getByTestId("stat-users")).toHaveTextContent("5");
    expect(screen.getByTestId("stat-tasks")).toHaveTextContent("120");
    expect(screen.getByText("1.0 MB stored")).toBeInTheDocument();
    expect(screen.getByTestId("stat-signups")).toHaveTextContent("Open");
    await userEvent.click(screen.getByRole("button", { name: "Change in Settings" }));
    expect(onOpenSettings).toHaveBeenCalled();
  });
  it("shows Closed, and passes axe", async () => {
    Object.assign(state.settings, { data: { settings: { signupEnabled: false }, meta: {} } });
    Object.assign(state.overview, { data: overview });
    const { container } = render(<OverviewPanel onOpenSettings={() => undefined} />);
    expect(screen.getByTestId("stat-signups")).toHaveTextContent("Closed");
    expect(await a11yViolations(container)).toEqual([]);
  });
  it("shows an error", () => {
    Object.assign(state.overview, { data: undefined, isError: true, error: new Error("Down") });
    render(<OverviewPanel onOpenSettings={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Down");
  });
});

describe("AdminDashboard", () => {
  const go = (search: string) => window.history.replaceState(null, "", `/${search}`);
  beforeEach(() => Object.assign(state.overview, { data: { users: 1, admins: 1, disabled: 0, workspaces: 1, boards: 0, tasks: 0, attachments: 0, attachmentBytes: 0 } }));

  it("opens on the overview and marks the current section", () => {
    go("?page=admin");
    render(<AdminDashboard currentUserId="u1" />);
    expect(screen.getByRole("heading", { name: "Administration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("navigation", { name: "Administration sections" })).toBeInTheDocument();
  });

  it("follows ?tab= and updates the URL when a section is chosen", async () => {
    go("?page=admin&tab=users");
    render(<AdminDashboard currentUserId="u1" />);
    expect(screen.getByRole("heading", { name: "Users" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(window.location.search).toContain("tab=settings");
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Audit log" }));
    expect(await screen.findByRole("heading", { name: "Audit log" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(window.location.search).not.toContain("tab=");
  });

  it("falls back to the overview for an unknown tab and cleans the URL", async () => {
    go("?page=admin&tab=nonsense");
    render(<AdminDashboard currentUserId="u1" />);
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await waitFor(() => expect(window.location.search).not.toContain("nonsense"));
  });

  it("the overview's Change in Settings link switches section", async () => {
    go("?page=admin");
    render(<AdminDashboard currentUserId="u1" />);
    await userEvent.click(screen.getByRole("button", { name: "Change in Settings" }));
    await waitFor(() => expect(window.location.search).toContain("tab=settings"));
    await act(async () => undefined);
  });

  it("passes axe", async () => {
    go("?page=admin");
    const { container } = render(<AdminDashboard currentUserId="u1" />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("NotAuthorized", () => {
  it("tells a non-admin plainly, as an alert, and passes axe", async () => {
    const { container } = render(<NotAuthorized />);
    expect(screen.getByRole("alert")).toHaveTextContent("Administrators only");
    expect(await a11yViolations(container)).toEqual([]);
  });
});
