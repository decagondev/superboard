import { describe, expect, it } from "vitest";
import { isEditableTarget, shortcutFor, type ShortcutEvent } from "./shortcuts";

const el = (tagName: string, extra: Record<string, unknown> = {}) =>
  ({ tagName, getAttribute: () => null, isContentEditable: false, ...extra }) as unknown as EventTarget;

const ev = (over: Partial<ShortcutEvent> = {}): ShortcutEvent => ({
  key: "n",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  target: el("BODY"),
  ...over,
});
const none = { dialogOpen: false };

describe("isEditableTarget (S24 unit)", () => {
  it("treats text-like fields as editable and buttons/checkboxes as not", () => {
    expect(isEditableTarget(el("TEXTAREA"))).toBe(true);
    expect(isEditableTarget(el("SELECT"))).toBe(true);
    expect(isEditableTarget(el("INPUT", { type: "text" }))).toBe(true);
    expect(isEditableTarget(el("INPUT", { type: "search" }))).toBe(true);
    expect(isEditableTarget(el("INPUT", { type: "date" }))).toBe(true);
    expect(isEditableTarget(el("INPUT", { type: "checkbox" }))).toBe(false);
    expect(isEditableTarget(el("INPUT", { type: "radio" }))).toBe(false);
    expect(isEditableTarget(el("BUTTON"))).toBe(false);
    expect(isEditableTarget(el("DIV", { isContentEditable: true }))).toBe(true);
    expect(isEditableTarget(el("DIV", { getAttribute: () => "true" }))).toBe(true);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({} as EventTarget)).toBe(false);
  });
});

describe("shortcutFor (S24 unit)", () => {
  it("Ctrl+K and Cmd+K open the palette, even from inside an input", () => {
    expect(shortcutFor(ev({ key: "k", ctrlKey: true }), none)).toBe("palette");
    expect(shortcutFor(ev({ key: "K", metaKey: true }), none)).toBe("palette");
    expect(shortcutFor(ev({ key: "k", ctrlKey: true, target: el("INPUT", { type: "text" }) }), none)).toBe("palette");
    expect(shortcutFor(ev({ key: "k", ctrlKey: true }), { dialogOpen: true })).toBe("palette"); // toggles it closed
  });

  it("ignores near-miss chords: Alt/Shift variants, bare K, and auto-repeat", () => {
    expect(shortcutFor(ev({ key: "k" }), none)).toBeNull();
    expect(shortcutFor(ev({ key: "k", ctrlKey: true, shiftKey: true }), none)).toBeNull();
    expect(shortcutFor(ev({ key: "k", ctrlKey: true, altKey: true }), none)).toBeNull();
    expect(shortcutFor(ev({ key: "k", ctrlKey: true, repeat: true }), none)).toBeNull();
  });

  it("plain N starts a new card", () => {
    expect(shortcutFor(ev(), none)).toBe("new-task");
    expect(shortcutFor(ev({ key: "N" }), none)).toBe("new-task"); // Caps Lock on
    expect(shortcutFor(ev({ key: "N", shiftKey: true }), none)).toBeNull(); // Shift+N is a different shortcut
  });

  it("N never fires while typing, with a modifier, with a modal open, or during IME composition", () => {
    expect(shortcutFor(ev({ target: el("INPUT", { type: "text" }) }), none)).toBeNull();
    expect(shortcutFor(ev({ target: el("TEXTAREA") }), none)).toBeNull();
    expect(shortcutFor(ev({ ctrlKey: true }), none)).toBeNull(); // leave Ctrl+N to the browser
    expect(shortcutFor(ev({ metaKey: true }), none)).toBeNull();
    expect(shortcutFor(ev({ altKey: true }), none)).toBeNull();
    expect(shortcutFor(ev(), { dialogOpen: true })).toBeNull();
    expect(shortcutFor(ev({ isComposing: true }), none)).toBeNull();
    expect(shortcutFor(ev({ repeat: true }), none)).toBeNull();
    expect(shortcutFor(ev({ target: el("INPUT", { type: "checkbox" }) }), none)).toBe("new-task");
  });

  it("other keys do nothing", () => {
    expect(shortcutFor(ev({ key: "x" }), none)).toBeNull();
    expect(shortcutFor(ev({ key: "Escape" }), none)).toBeNull();
  });
});
