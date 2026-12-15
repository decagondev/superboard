export type InboxBucket = "overdue" | "today" | "upcoming" | "noDate";
export const INBOX_BUCKETS: readonly InboxBucket[] = ["overdue", "today", "upcoming", "noDate"];

const PRIORITY_RANK: Record<string, number> = { urgent: 3, high: 2, medium: 1, low: 0 };

type InboxItem = { id: string; dueDate: string | null; priority: string };

/** `YYYY-MM-DD` part of a stored due date (UTC calendar date), or null. */
function dayKey(dueDate: string | null): string | null {
  return dueDate ? dueDate.slice(0, 10) : null;
}

/** Compares calendar dates only, never instants, so time zones cannot shift a task a day. */
export function bucketFor(dueDate: string | null, todayKey: string): InboxBucket {
  const key = dayKey(dueDate);
  if (key === null) return "noDate";
  if (key < todayKey) return "overdue";
  if (key === todayKey) return "today";
  return "upcoming";
}

/**
 * Buckets items into Overdue / Today / Upcoming / No Date. Overdue and Upcoming are ordered by
 * due date, then urgency; Today and No Date by urgency. Ties break on id so output is stable.
 */
export function groupInbox<T extends InboxItem>(items: readonly T[], todayKey: string): Record<InboxBucket, T[]> {
  const groups: Record<InboxBucket, T[]> = { overdue: [], today: [], upcoming: [], noDate: [] };
  for (const item of items) groups[bucketFor(item.dueDate, todayKey)].push(item);

  const byUrgency = (a: T, b: T) =>
    (PRIORITY_RANK[b.priority] ?? 1) - (PRIORITY_RANK[a.priority] ?? 1) || a.id.localeCompare(b.id);
  const byDueThenUrgency = (a: T, b: T) =>
    (dayKey(a.dueDate) ?? "").localeCompare(dayKey(b.dueDate) ?? "") || byUrgency(a, b);

  groups.overdue.sort(byDueThenUrgency);
  groups.upcoming.sort(byDueThenUrgency);
  groups.today.sort(byUrgency);
  groups.noDate.sort(byUrgency);
  return groups;
}
