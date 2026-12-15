import { useEffect, type RefObject } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/** Tabbable descendants in DOM order, skipping hidden ones. */
export function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute("hidden") && el.getAttribute("aria-hidden") !== "true"
  );
}

/**
 * Where Tab should go to stay inside the dialog. `current` is the index of the focused element
 * among the focusable ones, or -1 when focus is on the dialog itself or outside it.
 * Returns null when the browser's natural order is already correct.
 */
export function nextFocusIndex(count: number, current: number, shift: boolean): number | null {
  if (count === 0) return -2; // nothing focusable: keep focus on the container
  if (shift) return current <= 0 ? count - 1 : null;
  return current === -1 || current === count - 1 ? 0 : null;
}

/**
 * Modal focus management: focus moves into the dialog on mount, Tab / Shift+Tab cycle inside it,
 * and focus returns to whatever opened it when it closes.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const previous = document.activeElement as HTMLElement | null;
    root.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Tab" || !root) return;
      const items = getFocusable(root);
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(items.length, current === -1 && document.activeElement !== root ? -1 : current, e.shiftKey);
      if (next === null) return;
      e.preventDefault();
      if (next === -2) root.focus();
      else items[next]?.focus();
    }
    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("keydown", onKeyDown);
      previous?.focus?.();
    };
  }, [ref]);
}
