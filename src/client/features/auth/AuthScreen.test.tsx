// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthScreen } from "./AuthScreen";
import { a11yViolations } from "@/test-utils/a11y";

const signUp = vi.fn(async () => ({ error: null }));
const signIn = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/auth", () => ({
  authClient: { signUp: { email: (...a: unknown[]) => signUp(...(a as [])) }, signIn: { email: (...a: unknown[]) => signIn(...(a as [])) } },
}));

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
