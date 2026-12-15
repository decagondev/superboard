import { showToast } from "./toast";

/** Rejections that are expected control flow, not bugs worth a toast. */
function isBenign(reason: unknown): boolean {
  if (!reason || typeof reason !== "object") return false;
  const name = (reason as { name?: string }).name;
  // fetch/AbortController cancellations and TanStack Query's CancelledError (e.g. cancelQueries)
  return name === "AbortError" || name === "CancelledError";
}

/**
 * Surfaces errors nothing else handled. `unhandledrejection` (a forgotten await/catch) becomes a
 * single friendly toast, since duplicates are collapsed by `showToast`; the original error is
 * still logged. Returns a cleanup function.
 */
export function installGlobalErrorHandlers(
  target: Pick<Window, "addEventListener" | "removeEventListener"> = window,
  notify: (message: string) => void = (m) => showToast(m)
): () => void {
  const onRejection = (event: Event) => {
    const reason = (event as unknown as { reason?: unknown }).reason;
    if (isBenign(reason)) return;
    console.error("Unhandled promise rejection:", reason);
    notify("Something went wrong. Please try again.");
  };
  const onError = (event: Event) => {
    const error = (event as unknown as { error?: unknown }).error;
    if (!error) return; // resource-load errors and cross-origin "Script error." carry no detail
    console.error("Uncaught error:", error);
    notify("Something went wrong. Please try again.");
  };
  target.addEventListener("unhandledrejection", onRejection);
  target.addEventListener("error", onError);
  return () => {
    target.removeEventListener("unhandledrejection", onRejection);
    target.removeEventListener("error", onError);
  };
}
