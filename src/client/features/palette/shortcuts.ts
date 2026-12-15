const NON_TEXT_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image"]);

/** True for elements where typing letters must not trigger single-key shortcuts. */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el !== "object" || !("tagName" in el)) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return !NON_TEXT_INPUTS.has(((el as HTMLInputElement).type ?? "text").toLowerCase());
  return Boolean(el.isContentEditable) || el.getAttribute?.("contenteditable") === "true";
}

export type ShortcutAction = "palette" | "new-task" | null;

export type ShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
  isComposing?: boolean;
  repeat?: boolean;
};

/**
 * Maps a keydown to an app shortcut.
 *  - Ctrl/Cmd+K toggles the palette from anywhere (even inside inputs, as users expect).
 *  - Plain "n" starts a new card, but never while typing, while any modal dialog is open, or
 *    with a modifier held (so browser/OS shortcuts such as Ctrl+N are left alone).
 */
export function shortcutFor(e: ShortcutEvent, ctx: { dialogOpen: boolean }): ShortcutAction {
  if (e.isComposing) return null; // IME composition
  const key = e.key.toLowerCase();
  if (key === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) return e.repeat ? null : "palette";
  if (key === "n" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
    if (ctx.dialogOpen || isEditableTarget(e.target) || e.repeat) return null;
    return "new-task";
  }
  return null;
}
