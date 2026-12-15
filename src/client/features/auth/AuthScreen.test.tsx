// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthScreen } from "./AuthScreen";
import { a11yViolations } from "@/test-utils/a11y";

const signUp = vi.fn(async () => ({ error: null }));
const signIn = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/auth", () => ({
  authClient: { signUp: { email: (...a: unknown[]) => signUp(...(a as [])) }, signIn: { email: (...a: unknown[]) => signIn(...(a as [])) } },
}));

const refetch = vi.fn();
let config: { data: { signupEnabled: boolean } | undefined } = { data: { signupEnabled: true } };
vi.mock("./useConfig", () => ({ useConfig: () => ({ ...config, refetch }) }));
const open = () => (config = { data: { signupEnabled: true } });
const closed = () => (config = { data: { signupEnabled: false } });

describe("AuthScreen form labels (#88)", () => {
  it("sign-in: every field is reachable by its label, so screen readers announce a name", () => {
    render(<AuthScreen />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.queryByLabelText("Full Name")).not.toBeInTheDocument();
  });

  it("sign-up: the name field is labelled too", async () => {
    render(<AuthScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(screen.getByLabelText("Full Name")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("clicking a label text focuses its field", async () => {
    render(<AuthScreen />);
    await userEvent.click(screen.getByText("Email"));
    expect(screen.getByLabelText("Email")).toHaveFocus();
    await userEvent.click(screen.getByText("Password"));
    expect(screen.getByLabelText("Password")).toHaveFocus();
  });

  it("a user of assistive tech can fill and submit the form using only the labels", async () => {
    render(<AuthScreen />);
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Password123!{Enter}");
    expect(signIn).toHaveBeenCalledWith({ email: "ada@example.com", password: "Password123!" });
  });

  it("each sign-up field id is unique, so two forms on a page could never share a label", () => {
    const { container } = render(<AuthScreen />);
    const ids = [...container.querySelectorAll("input")].map((i) => i.id);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("passes axe in both modes", async () => {
    const { container } = render(<AuthScreen />);
    expect(await a11yViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("AuthScreen when sign-ups are closed (S37)", () => {
  it("is open while the configuration is loading or unavailable: the server is the real gate", () => {
    config = { data: undefined };
    render(<AuthScreen />);
    expect(screen.getByRole("button", { name: "Create Account" })).toBeInTheDocument();
    expect(screen.queryByTestId("signups-closed")).not.toBeInTheDocument();
    open();
  });

  it("hides the Create Account tab and says why", () => {
    closed();
    render(<AuthScreen />);
    expect(screen.queryByRole("button", { name: "Create Account" })).not.toBeInTheDocument();
    // with only one choice left there is no tab bar at all: just the form
    expect(screen.getAllByRole("button", { name: "Sign In" })).toHaveLength(1);
    expect(screen.getByTestId("signups-closed")).toHaveTextContent("Sign-ups are closed");
    expect(screen.getByLabelText("Email")).toBeInTheDocument(); // sign-in still works
    open();
  });

  it("lets an invited person reach the sign-up form, explains the rule, and lets them go back", async () => {
    closed();
    render(<AuthScreen />);
    await userEvent.click(screen.getByRole("button", { name: "I have an invitation" }));
    expect(screen.getByLabelText("Full Name")).toBeInTheDocument();
    expect(screen.getByTestId("invite-only")).toHaveTextContent("email address your workspace invitation was sent to");
    await userEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.queryByLabelText("Full Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Account" })).not.toBeInTheDocument();
    open();
  });

  it("leaves the sign-up form if the admin closes sign-ups while it is open", async () => {
    open();
    const { rerender } = render(<AuthScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Create Account" }));
    expect(screen.getByLabelText("Full Name")).toBeInTheDocument();
    closed();
    rerender(<AuthScreen />);
    await waitFor(() => expect(screen.queryByLabelText("Full Name")).not.toBeInTheDocument());
    expect(screen.getByTestId("signups-closed")).toBeInTheDocument();
    open();
  });

  it("shows the server's message and re-checks the configuration when a sign-up is refused as closed", async () => {
    open();
    refetch.mockClear();
    signUp.mockResolvedValueOnce({ error: { message: "Sign-ups are closed. Ask the owner.", code: "SIGNUP_CLOSED" } } as never);
    render(<AuthScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Create Account" }));
    await userEvent.type(screen.getByLabelText("Full Name"), "Eve");
    await userEvent.type(screen.getByLabelText("Email"), "eve@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Password123!{Enter}");
    expect(await screen.findByText("Sign-ups are closed. Ask the owner.")).toBeInTheDocument();
    expect(refetch).toHaveBeenCalled();
  });

  it("passes axe in the closed states", async () => {
    closed();
    const { container } = render(<AuthScreen />);
    expect(await a11yViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "I have an invitation" }));
    expect(await a11yViolations(container)).toEqual([]);
    open();
  });
});
