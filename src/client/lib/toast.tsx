import { useSyncExternalStore } from "react";

type Toast = { id: number; message: string };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Shows a transient error toast (auto-dismisses after 5s). */
export function showToast(message: string) {
  const id = nextId++;
  toasts = [...toasts, { id, message }];
  emit();
  if (typeof window !== "undefined") {
    window.setTimeout(() => dismissToast(id), 5000);
  }
}

export function getToasts(): Toast[] {
  return toasts;
}

export function clearToasts() {
  toasts = [];
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ToastViewport() {
  const items = useSyncExternalStore(subscribe, getToasts, getToasts);
  if (items.length === 0) return null;
  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-2" aria-live="assertive">
      {items.map((t) => (
        <div
          key={t.id}
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-950 px-4 py-2.5 text-sm text-rose-100 shadow-lg"
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss"
            className="text-rose-300 hover:text-white"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
