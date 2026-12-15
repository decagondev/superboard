export type DueStatus = "overdue" | "today" | "upcoming";

/** `YYYY-MM-DD` of the stored due date (stored as UTC midnight). */
export function dueDateInputValue(due: string | null): string {
  return due ? due.slice(0, 10) : "";
}

/** `YYYY-MM-DD` for "today" in the user's local calendar. */
function localDateKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Compares calendar dates only, so timezones never flip a card to overdue early. */
export function dueDateStatus(
  due: string | null,
  isCompleted: boolean,
  now: Date = new Date()
): DueStatus | null {
  if (!due || isCompleted) return null;
  const dueKey = dueDateInputValue(due);
  const today = localDateKey(now);
  if (dueKey < today) return "overdue";
  if (dueKey === today) return "today";
  return "upcoming";
}

export function formatDueDate(due: string): string {
  return new Date(due).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
