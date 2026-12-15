// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ErrorBoundary } from "./ErrorBoundary";
import { a11yViolations } from "@/test-utils/a11y";

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error("kaboom");
  return <p>All good</p>;
}

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  // React logs caught render errors; silence the expected noise but keep the spy to assert on it
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("ErrorBoundary (S24)", () => {
  it("renders children normally", () => {
    render(
      <ErrorBoundary>
        <Bomb explode={false} />
      </ErrorBoundary>
    );
    expect(screen.getByText("All good")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary")).toBeNull();
  });

  it("catches a render error, shows an accessible alert fallback and reports it", () => {
    const onError = vi.fn();
    render(
      <ErrorBoundary onError={onError}>
        <Bomb explode />
      </ErrorBoundary>
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.getByText("kaboom")).toBeInTheDocument(); // behind "Technical details"
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toBe("kaboom");
    expect(errorSpy).toHaveBeenCalled(); // still logged for debugging
  });

  it("'Try again' re-renders the children once the cause is gone", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [explode, setExplode] = useState(true);
      return (
        <>
          <button onClick={() => setExplode(false)}>Fix it</button>
          <ErrorBoundary>
            <Bomb explode={explode} />
          </ErrorBoundary>
        </>
      );
    }
    render(<Harness />);
    expect(screen.getByTestId("error-boundary")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fix it" }));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("All good")).toBeInTheDocument();
    expect(screen.queryByTestId("error-boundary")).toBeNull();
  });

  it("clears itself automatically when resetKeys change (e.g. navigating to another board)", () => {
    const { rerender } = render(
      <ErrorBoundary resetKeys={["board-1"]}>
        <Bomb explode />
      </ErrorBoundary>
    );
    expect(screen.getByTestId("error-boundary")).toBeInTheDocument();
    rerender(
      <ErrorBoundary resetKeys={["board-1"]}>
        <Bomb explode={false} />
      </ErrorBoundary>
    );
    expect(screen.getByTestId("error-boundary")).toBeInTheDocument(); // same key: stays put
    rerender(
      <ErrorBoundary resetKeys={["board-2"]}>
        <Bomb explode={false} />
      </ErrorBoundary>
    );
    expect(screen.getByText("All good")).toBeInTheDocument();
  });

  it("a section boundary isolates the failure from its siblings", () => {
    render(
      <div>
        <nav aria-label="Sidebar">Sidebar still works</nav>
        <ErrorBoundary variant="section">
          <Bomb explode />
        </ErrorBoundary>
      </div>
    );
    expect(screen.getByText("Sidebar still works")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("'Reload page' reloads", async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...original, reload } });
    render(
      <ErrorBoundary>
        <Bomb explode />
      </ErrorBoundary>
    );
    await user.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledTimes(1);
    Object.defineProperty(window, "location", { configurable: true, value: original });
  });

  it("fallback has no accessibility violations (axe)", async () => {
    const { container } = render(
      <ErrorBoundary variant="section">
        <Bomb explode />
      </ErrorBoundary>
    );
    expect(await a11yViolations(container)).toEqual([]);
  });
});
