import { useSyncExternalStore } from "react";

export type ToastKind = "error" | "success" | "info";
type Toast = { id: number; message: string; kind: ToastKind };

const DEDUPE_WINDOW_MS = 3000;
const DISMISS_MS = 5000;

let toasts: Toast[] = [];
let nextId = 1;
const recent = new Map<string, number>();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/**
 * Shows a transient toast (error by default; auto-dismisses after 5s). An identical message of
 * the same kind within 3s is dropped, so a burst of failing requests shows one toast, not ten.
 */
export function showToast(message: string, options: { kind?: ToastKind } = {}) {
  const kind = options.kind ?? "error";
  const key = `${kind}:${message}`;
  const now = Date.now();
  const last = recent.get(key);
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return;
  recent.set(key, now);
  if (recent.size > 50) {
    for (const [k, t] of recent) if (now - t >= DEDUPE_WINDOW_MS) recent.delete(k);
  }

  const id = nextId++;
  toasts = [...toasts, { id, message, kind }];
  emit();
  if (typeof window !== "undefined") {
    window.setTimeout(() => dismissToast(id), DISMISS_MS);
  }
}

export function getToasts(): Toast[] {
  return toasts;
}

export function clearToasts() {
  toasts = [];
  recent.clear();
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const STYLES: Record<ToastKind, string> = {
  error: "border-rose-500/40 bg-rose-950 text-rose-100",
  success: "border-emerald-500/40 bg-emerald-950 text-emerald-100",
  info: "border-sky-500/40 bg-slate-900 text-slate-100",
};

export function ToastViewport() {
  const items = useSyncExternalStore(subscribe, getToasts, getToasts);
  if (items.length === 0) return null;
  return (
    <div className="fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          // errors interrupt (assertive alert); confirmations are polite status updates
          role={t.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-3 rounded-lg border px-4 py-2.5 text-sm shadow-lg ${STYLES[t.kind]}`}
        >
          <span className="flex-1">{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
