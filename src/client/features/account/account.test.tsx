// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { a11yViolations } from "@/test-utils/a11y";
import { clearToasts, getToasts } from "@/lib/toast";
import { describeUserAgent } from "./describeUserAgent";
import { AccountPage } from "./AccountPage";

// ---- the data layer, mocked: the Better Auth endpoints behind these are covered by the worker's account tests ----
const session = {
  data: { user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com", role: "user", createdAt: "2026-12-01T10:00:00.000Z" }, session: { id: "s-here" } } as unknown,
};
const signOut = vi.fn();
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, authClient: { useSession: () => session, signOut: (...a: unknown[]) => signOut(...a) } };
});

const workspaces = { data: undefined as unknown, isLoading: false };
vi.mock("@/features/workspaces/hooks/useWorkspaces", () => ({ useWorkspaces: () => workspaces }));

const sessionsState = { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown };
const mutations = { name: vi.fn(), password: vi.fn(), others: vi.fn(), revoke: vi.fn() };
vi.mock("./hooks", () => ({
  useSessions: () => sessionsState,
  useUpdateName: () => ({ mutateAsync: mutations.name, isPending: false }),
  useChangePassword: () => ({ mutateAsync: mutations.password, isPending: false }),
  useRevokeOtherSessions: () => ({ mutateAsync: mutations.others, isPending: false }),
  useRevokeSession: () => ({ mutateAsync: mutations.revoke, isPending: false }),
}));

const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const SAFARI_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const hours = (n: number) => new Date(Date.now() - n * 3600_000).toISOString();

beforeEach(() => {
  (session.data as { user: Record<string, unknown> }).user = { id: "u1", name: "Ada Lovelace", email: "ada@example.com", role: "user", createdAt: "2026-12-01T10:00:00.000Z" };
  Object.assign(workspaces, { data: { workspaces: [{ id: "w1", name: "Ada's Workspace", role: "admin" }, { id: "w2", name: "Shared", role: "member" }] }, isLoading: false });
  Object.assign(sessionsState, {
    data: [
      { id: "s-old", token: "tok-old", userAgent: SAFARI_IOS, ipAddress: "203.0.113.7", createdAt: hours(30), expiresAt: hours(-100) },
      { id: "s-here", token: "tok-here", userAgent: CHROME_WIN, ipAddress: null, createdAt: hours(1), expiresAt: hours(-100) },
    ],
    isLoading: false,
    isError: false,
    error: null,
  });
  for (const fn of [...Object.values(mutations), signOut]) fn.mockReset().mockResolvedValue({});
  clearToasts();
});

describe("describeUserAgent", () => {
  it("names the browser and the operating system", () => {
    expect(describeUserAgent(CHROME_WIN)).toBe("Chrome on Windows");
    expect(describeUserAgent(SAFARI_IOS)).toBe("Safari on iOS");
    expect(describeUserAgent("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0")).toBe("Firefox on Linux");
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36 Edg/120.0")).toBe("Edge on Windows");
    expect(describeUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(describeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605 Version/17 Safari/605")).toBe("Safari on macOS");
    expect(describeUserAgent("node")).toBe("Command-line client");
  });
  it("never throws and says so when it does not know", () => {
    for (const v of [null, undefined, "", "???", "Mozilla/5.0"]) expect(describeUserAgent(v as string)).toBe("Unknown device");
  });
});

describe("AccountPage", () => {
  it("shows who you are: name, email, how long you have been a member, and your role in the app", () => {
    render(<AccountPage />);
    expect(screen.getByRole("heading", { name: "Account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toHaveValue("Ada Lovelace");
    expect(screen.getByTestId("account-email")).toHaveTextContent("ada@example.com");
    expect(screen.getByTestId("platform-role")).toHaveTextContent("User");
    expect(screen.getByText(/Member since/)).toBeInTheDocument();
    expect(screen.getByText(/To change your email, ask an administrator/)).toBeInTheDocument();
  });

  it("says Administrator for an admin, and keeps that apart from the workspace roles", () => {
    (session.data as { user: Record<string, unknown> }).user.role = "admin";
    render(<AccountPage />);
    expect(screen.getByTestId("platform-role")).toHaveTextContent("Administrator");
    expect(screen.getByText(/separate from your role in each workspace/)).toBeInTheDocument();
    const ws = screen.getByRole("region", { name: "My workspaces" });
    expect(within(ws).getByText("Workspace admin")).toBeInTheDocument();
    expect(within(ws).getByText("Member")).toBeInTheDocument();
  });

  it("renders nothing when there is no session (the app shows the sign-in screen)", () => {
    const original = session.data;
    session.data = null;
    const { container } = render(<AccountPage />);
    expect(container).toBeEmptyDOMElement();
    session.data = original;
  });

  it("offers the Administration link only to admins, and it calls its handler", async () => {
    const onOpenAdmin = vi.fn();
    const first = render(<AccountPage onOpenAdmin={onOpenAdmin} />);
    expect(screen.queryByRole("button", { name: /Open Administration/ })).not.toBeInTheDocument(); // handler given, but not an admin
    first.unmount();
    (session.data as { user: Record<string, unknown> }).user.role = "admin";
    render(<AccountPage onOpenAdmin={onOpenAdmin} />);
    await userEvent.click(screen.getByRole("button", { name: /Open Administration/ }));
    expect(onOpenAdmin).toHaveBeenCalled();
  });

  it("signs out", async () => {
    render(<AccountPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
  });
});

describe("Profile: display name", () => {
  it("Save is disabled until the name changes, then saves the trimmed name and confirms", async () => {
    render(<AccountPage />);
    const save = screen.getByRole("button", { name: "Save name" });
    expect(save).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Display name"));
    await userEvent.type(screen.getByLabelText("Display name"), "  Ada King  ");
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(mutations.name).toHaveBeenCalledWith("Ada King");
    await waitFor(() => expect(getToasts().some((t) => t.message === "Name saved")).toBe(true));
  });

  it("refuses an empty name without calling the server, and shows a server failure", async () => {
    render(<AccountPage />);
    await userEvent.clear(screen.getByLabelText("Display name"));
    await userEvent.type(screen.getByLabelText("Display name"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("Name is required");
    expect(mutations.name).not.toHaveBeenCalled();

    mutations.name.mockRejectedValueOnce(new Error("Name rejected"));
    await userEvent.clear(screen.getByLabelText("Display name"));
    await userEvent.type(screen.getByLabelText("Display name"), "Ada Two");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Name rejected")).toBeInTheDocument();
  });
});

describe("Change password", () => {
  const fill = async (cur: string, next: string, conf: string) => {
    if (cur) await userEvent.type(screen.getByLabelText("Current password"), cur);
    if (next) await userEvent.type(screen.getByLabelText("New password"), next);
    if (conf) await userEvent.type(screen.getByLabelText("Confirm new password"), conf);
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  };

  it.each([
    ["", "Long-enough-1", "Long-enough-1", "Enter your current password"],
    ["old-password", "short", "short", "at least 8 characters"],
    ["old-password", "x".repeat(129), "x".repeat(129), "at most 128 characters"],
    ["same-password", "same-password", "same-password", "must be different from the current one"],
    ["old-password", "Long-enough-1", "Long-enough-2", "do not match"],
  ])("refuses %j / %j / %j before calling the server", async (cur, next, conf, message) => {
    render(<AccountPage />);
    await fill(cur, next, conf);
    expect(screen.getByText(new RegExp(message))).toBeInTheDocument();
    expect(mutations.password).not.toHaveBeenCalled();
  });

  it("changes the password, clears the form, and says other devices were signed out", async () => {
    render(<AccountPage />);
    await fill("old-password", "Long-enough-1", "Long-enough-1");
    expect(mutations.password).toHaveBeenCalledWith({ currentPassword: "old-password", newPassword: "Long-enough-1" });
    await waitFor(() => expect(getToasts().some((t) => t.message.includes("other devices have been signed out"))).toBe(true));
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("shows the server's reason (for example a wrong current password) and keeps what was typed", async () => {
    mutations.password.mockRejectedValueOnce(new Error("Invalid password"));
    render(<AccountPage />);
    await fill("wrong-one", "Long-enough-1", "Long-enough-1");
    expect(await screen.findByText("Invalid password")).toBeInTheDocument();
    expect(screen.getByLabelText("New password")).toHaveValue("Long-enough-1");
  });

  it("Show passwords reveals all three fields", async () => {
    render(<AccountPage />);
    for (const l of ["Current password", "New password", "Confirm new password"]) expect(screen.getByLabelText(l)).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByLabelText("Show passwords"));
    for (const l of ["Current password", "New password", "Confirm new password"]) expect(screen.getByLabelText(l)).toHaveAttribute("type", "text");
  });
});

describe("My workspaces", () => {
  it("lists them with the workspace role, and says so when there are none or while loading", () => {
    const { unmount } = render(<AccountPage />);
    expect(screen.getByText("Ada's Workspace")).toBeInTheDocument();
    expect(screen.getByText("Shared")).toBeInTheDocument();
    unmount();
    Object.assign(workspaces, { data: { workspaces: [] } });
    const empty = render(<AccountPage />);
    expect(screen.getByText("You are not in any workspace yet.")).toBeInTheDocument();
    empty.unmount();
    Object.assign(workspaces, { data: undefined, isLoading: true });
    render(<AccountPage />);
    expect(within(screen.getByRole("region", { name: "My workspaces" })).getByRole("status")).toBeInTheDocument();
  });
});

describe("Sessions", () => {
  it("lists this device first, labelled, with a description and no Sign out button for it", () => {
    render(<AccountPage />);
    const items = within(screen.getByRole("region", { name: "Where you are signed in" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Chrome on Windows");
    expect(items[0]).toHaveTextContent("This device");
    expect(within(items[0]).queryByRole("button")).not.toBeInTheDocument();
    expect(items[1]).toHaveTextContent("Safari on iOS");
    expect(items[1]).toHaveTextContent("203.0.113.7");
  });

  it("signs out one other device by its token, and confirms", async () => {
    render(<AccountPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out Safari on iOS" }));
    expect(mutations.revoke).toHaveBeenCalledWith("tok-old");
    await waitFor(() => expect(getToasts().some((t) => t.message === "Signed out that device")).toBe(true));
  });

  it("signs out all other devices, and that button is disabled when there are none", async () => {
    const { unmount } = render(<AccountPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out other devices" }));
    expect(mutations.others).toHaveBeenCalled();
    unmount();
    Object.assign(sessionsState, { data: [(sessionsState.data as unknown[])[1]] });
    render(<AccountPage />);
    expect(screen.getByRole("button", { name: "Sign out other devices" })).toBeDisabled();
  });

  it("reports a failure to sign a device out, and a failure to load the list", async () => {
    mutations.revoke.mockRejectedValueOnce(new Error("Could not sign out that device"));
    const { unmount } = render(<AccountPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out Safari on iOS" }));
    await waitFor(() => expect(getToasts().some((t) => t.message === "Could not sign out that device")).toBe(true));
    unmount();
    Object.assign(sessionsState, { data: undefined, isError: true, error: new Error("Sessions unavailable") });
    render(<AccountPage />);
    expect(screen.getByText("Sessions unavailable")).toBeInTheDocument();
  });
});

describe("accessibility", () => {
  it("passes axe, with every field labelled, for a normal user and for an admin", async () => {
    const user = render(<AccountPage />);
    expect(await a11yViolations(user.container)).toEqual([]);
    user.unmount();
    (session.data as { user: Record<string, unknown> }).user.role = "admin";
    const admin = render(<AccountPage onOpenAdmin={() => undefined} />);
    expect(await a11yViolations(admin.container)).toEqual([]);
  });
});
