// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFocusable, nextFocusIndex, useFocusTrap } from "./focus-trap";

describe("nextFocusIndex (S24 unit)", () => {
  it("wraps Tab from the last control to the first, and Shift+Tab from the first (or the dialog) to the last", () => {
    expect(nextFocusIndex(3, 2, false)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
    expect(nextFocusIndex(3, -1, false)).toBe(0); // focus outside/on dialog: pull it in
  });

  it("leaves the natural order alone in the middle", () => {
    expect(nextFocusIndex(3, 0, false)).toBeNull();
    expect(nextFocusIndex(3, 1, false)).toBeNull();
    expect(nextFocusIndex(3, 1, true)).toBeNull();
    expect(nextFocusIndex(3, 2, true)).toBeNull();
  });

  it("keeps focus on the container when nothing inside is focusable", () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-2);
    expect(nextFocusIndex(0, -1, true)).toBe(-2);
  });
});

function Dialog({ children = null }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Dialog">
      <button>First</button>
      <input aria-label="Middle" />
      <button hidden>Hidden</button>
      <button disabled>Disabled</button>
      <button>Last</button>
      {children}
    </div>
  );
}

describe("useFocusTrap (S24)", () => {
  it("getFocusable skips hidden and disabled elements", () => {
    render(<Dialog />);
    expect(getFocusable(screen.getByRole("dialog")).map((e) => e.textContent || e.getAttribute("aria-label"))).toEqual(["First", "Middle", "Last"]);
  });

  it("moves focus into the dialog on mount and cycles Tab / Shift+Tab inside it", async () => {
    const user = userEvent.setup();
    render(<Dialog />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Middle")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    await user.tab(); // would leave the dialog: wraps to the start
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    await user.tab({ shift: true }); // and backwards: wraps to the end
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
  });

  it("restores focus to the element that opened the dialog when it closes", () => {
    function Harness({ open }: { open: boolean }) {
      return (
        <>
          <button>Opener</button>
          {open && <Dialog />}
        </>
      );
    }
    const { rerender } = render(<Harness open={false} />);
    screen.getByRole("button", { name: "Opener" }).focus();
    rerender(<Harness open />);
    expect(screen.getByRole("dialog")).toHaveFocus();
    rerender(<Harness open={false} />);
    expect(screen.getByRole("button", { name: "Opener" })).toHaveFocus();
  });
});
