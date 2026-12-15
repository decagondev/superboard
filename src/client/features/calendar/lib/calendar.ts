/**
 * Calendar maths on plain `YYYY-MM-DD` date keys (UTC calendar dates, the same representation
 * S13 uses for due dates), so timezones can never shift a task onto a different day.
 */

export type YearMonth = { year: number; month: number }; // month: 0-11

export type CalendarDay = {
  /** `YYYY-MM-DD` */
  key: string;
  day: number;
  inMonth: boolean;
};

export const DAY_PREFIX = "day:";
export const UNSCHEDULED_ID = `${DAY_PREFIX}none`;

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateKey(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The user's local calendar "today" as a date key. */
export function localTodayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function currentMonth(now: Date = new Date()): YearMonth {
  return { year: now.getFullYear(), month: now.getMonth() };
}

/** `?month=2026-12` -> month. Anything invalid falls back to `fallback` (the current month). */
export function parseMonth(value: string | null | undefined, fallback: YearMonth = currentMonth()): YearMonth {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? "");
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1 } : fallback;
}

export function formatMonthParam({ year, month }: YearMonth): string {
  return `${year}-${pad(month + 1)}`;
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const total = year * 12 + month + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}

export function monthLabel({ year, month }: YearMonth): string {
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Always 6 weeks x 7 days so the grid height is stable between months. `weekStart`: 0 = Sunday.
 */
export function monthGrid({ year, month }: YearMonth, weekStart = 0): CalendarDay[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() - weekStart + 7) % 7;
  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(Date.UTC(year, month, 1 - offset + w * 7 + d));
      week.push({
        key: toDateKey(date),
        day: date.getUTCDate(),
        inMonth: date.getUTCMonth() === month,
      });
    }
    weeks.push(week);
  }
  return weeks;
}

type Dated = { id: string; dueDate: string | null; position: number };

/** Maps `YYYY-MM-DD` -> tasks due that day (card order). Undated tasks are skipped. */
export function groupByDueDate<T extends Dated>(tasks: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const t of tasks) {
    if (!t.dueDate) continue;
    const key = t.dueDate.slice(0, 10);
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  for (const [key, list] of map) {
    map.set(
      key,
      [...list].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    );
  }
  return map;
}

export type DropResult =
  | { changed: true; dueDate: string | null }
  | { changed: false };

/**
 * Result of dropping a task on a droppable id: `day:YYYY-MM-DD` sets that due date,
 * `day:none` clears it. Dropping on the day it is already on (or anything unknown) is a no-op.
 */
export function resolveDrop(task: { dueDate: string | null }, overId: string | null | undefined): DropResult {
  if (!overId || !overId.startsWith(DAY_PREFIX)) return { changed: false };
  const target = overId.slice(DAY_PREFIX.length);
  const current = task.dueDate ? task.dueDate.slice(0, 10) : null;
  if (target === "none") return current === null ? { changed: false } : { changed: true, dueDate: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) return { changed: false };
  const real = new Date(`${target}T00:00:00.000Z`);
  if (Number.isNaN(real.getTime()) || toDateKey(real) !== target) return { changed: false };
  return target === current ? { changed: false } : { changed: true, dueDate: target };
}
