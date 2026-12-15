// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installGlobalErrorHandlers } from "./global-errors";

function fire(target: EventTarget, type: string, props: Record<string, unknown>) {
  const ev = new Event(type);
  Object.assign(ev, props);
  target.dispatchEvent(ev);
}

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("global error handlers (S24)", () => {
  it("turns an unhandled rejection into one friendly toast and logs the real error", () => {
    const target = new EventTarget() as unknown as Window;
    const notify = vi.fn();
    installGlobalErrorHandlers(target, notify);
    fire(target as unknown as EventTarget, "unhandledrejection", { reason: new Error("boom") });
    expect(notify).toHaveBeenCalledWith("Something went wrong. Please try again.");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("ignores benign cancellations (AbortError, TanStack CancelledError)", () => {
    const target = new EventTarget() as unknown as Window;
    const notify = vi.fn();
    installGlobalErrorHandlers(target, notify);
    fire(target as unknown as EventTarget, "unhandledrejection", { reason: Object.assign(new Error("x"), { name: "AbortError" }) });
    fire(target as unknown as EventTarget, "unhandledrejection", { reason: Object.assign(new Error("x"), { name: "CancelledError" }) });
    expect(notify).not.toHaveBeenCalled();
  });

  it("reports uncaught errors that carry an Error, but not detail-less resource/cross-origin errors", () => {
    const target = new EventTarget() as unknown as Window;
    const notify = vi.fn();
    installGlobalErrorHandlers(target, notify);
    fire(target as unknown as EventTarget, "error", { error: null, message: "Script error." });
    expect(notify).not.toHaveBeenCalled();
    fire(target as unknown as EventTarget, "error", { error: new Error("real bug") });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("returns a cleanup that detaches both listeners", () => {
    const target = new EventTarget() as unknown as Window;
    const notify = vi.fn();
    const cleanup = installGlobalErrorHandlers(target, notify);
    cleanup();
    fire(target as unknown as EventTarget, "unhandledrejection", { reason: new Error("late") });
    fire(target as unknown as EventTarget, "error", { error: new Error("late") });
    expect(notify).not.toHaveBeenCalled();
  });
});
