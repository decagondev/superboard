// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastViewport, clearToasts, dismissToast, getToasts, showToast } from "./toast";
import { a11yViolations } from "@/test-utils/a11y";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-14T12:00:00Z"));
});
afterEach(() => {
  act(() => clearToasts());
  vi.useRealTimers();
});

describe("toast system (S24)", () => {
  it("defaults to an error that interrupts assistive tech (role=alert)", () => {
    render(<ToastViewport />);
    act(() => showToast("Couldn't save"));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save");
  });

  it("success and info toasts are polite status messages, not alerts", () => {
    render(<ToastViewport />);
    act(() => {
      showToast("Saved!", { kind: "success" });
      showToast("FYI", { kind: "info" });
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([expect.stringContaining("Saved!"), expect.stringContaining("FYI")]);
  });

  it("drops an identical toast within 3s, but allows it again afterwards and for other kinds", () => {
    act(() => {
      showToast("Network error");
      showToast("Network error");
      showToast("Network error");
    });
    expect(getToasts()).toHaveLength(1);
    act(() => showToast("Network error", { kind: "info" }));
    expect(getToasts()).toHaveLength(2); // a different kind is a different message
    act(() => vi.advanceTimersByTime(3100));
    act(() => showToast("Network error"));
    expect(getToasts().filter((t) => t.kind === "error")).toHaveLength(2);
  });

  it("auto-dismisses after 5s and can be dismissed manually", () => {
    render(<ToastViewport />);
    act(() => showToast("Gone soon", { kind: "info" }));
    act(() => vi.advanceTimersByTime(4900));
    expect(screen.getByText("Gone soon")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByText("Gone soon")).toBeNull();

    act(() => showToast("Manual"));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Manual")).toBeNull();
    expect(() => dismissToast(999)).not.toThrow();
  });

  it("renders nothing when empty and has no accessibility violations (axe)", async () => {
    vi.useRealTimers(); // axe schedules work with real timers
    const { container } = render(<ToastViewport />);
    expect(container).toBeEmptyDOMElement();
    act(() => {
      showToast("An error");
      showToast("A success", { kind: "success" });
    });
    expect(await a11yViolations(container)).toEqual([]);
  });
});
