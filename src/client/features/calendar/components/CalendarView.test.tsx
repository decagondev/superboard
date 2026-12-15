import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarView } from "./CalendarView";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";

const task = (id: string, over: Partial<TaskItem> = {}): TaskItem => ({
  id,
  boardId: "b",
  listId: "l",
  parentTaskId: null,
  labelIds: [],
  assigneeId: null,
  title: id,
  position: 1024,
  isCompleted: false,
  description: null,
  priority: "medium",
  dueDate: null,
  ...over,
});

const dec = (day: number) => `2026-12-${String(day).padStart(2, "0")}T00:00:00.000Z`;

function render(tasks: TaskItem[], extra: Partial<Parameters<typeof CalendarView>[0]> = {}) {
  return renderToStaticMarkup(
    <CalendarView
      tasks={tasks}
      month={{ year: 2026, month: 11 }}
      onMonthChange={() => {}}
      onOpenTask={() => {}}
      onSetDueDate={() => {}}
      todayKey="2026-12-14"
      {...extra}
    />
  );
}

/** Returns the HTML of one day cell. */
function cell(html: string, date: string): string {
  const start = html.indexOf(`data-date="${date}"`);
  if (start === -1) return "";
  const next = html.indexOf('data-testid="calendar-day"', start);
  return html.slice(start, next === -1 ? undefined : next);
}

describe("CalendarView (S20)", () => {
  it("renders a 6x7 month grid with weekday headers, the month title and navigation", () => {
    const html = render([]);
    expect(html.match(/data-testid="calendar-day"/g)).toHaveLength(42);
    for (const d of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]) expect(html).toContain(`>${d}</div>`);
    expect(html).toContain("December 2026");
    expect(html).toContain('aria-label="Previous month"');
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain(">Today</button>");
  });

  it("places tasks on their due date and marks today", () => {
    const html = render([task("Ship release", { dueDate: dec(24) }), task("Retro", { dueDate: dec(24), position: 2048 })]);
    const day = cell(html, "2026-12-24");
    expect(day).toContain("Ship release");
    expect(day).toContain("Retro");
    expect(day.indexOf("Ship release")).toBeLessThan(day.indexOf("Retro")); // card order
    expect(cell(html, "2026-12-25")).not.toContain("Ship release");
    expect(cell(html, "2026-12-14")).toContain("Today, day 14");
  });

  it("lists undated tasks in the unscheduled drop zone, not on the grid", () => {
    const html = render([task("Someday"), task("Dated", { dueDate: dec(3) })]);
    const aside = html.slice(html.indexOf('data-testid="calendar-unscheduled"'));
    expect(aside).toContain("Someday");
    expect(aside).not.toContain("Dated");
    expect(aside).toContain("(1)");
    expect(cell(html, "2026-12-03")).toContain("Dated");
    // chips only render for scheduled tasks inside day cells, so the undated one is not in any cell
    expect(html.slice(0, html.indexOf('data-testid="calendar-unscheduled"'))).not.toContain("Someday");
  });

  it("collapses days with more than three tasks behind a '+N more' toggle", () => {
    const many = ["a", "b", "c", "d", "e"].map((id, i) => task(id, { dueDate: dec(10), position: 1024 * (i + 1) }));
    const collapsed = cell(render(many), "2026-12-10");
    expect(collapsed).toContain("+2 more");
    expect(collapsed).not.toContain(">e<");
    const open = cell(render(many, { initiallyExpanded: ["2026-12-10"] }), "2026-12-10");
    expect(open).toContain("Show less");
    expect(open).toContain(">e<");
  });

  it("shows tasks due in adjacent-month padding days and escapes hostile titles", () => {
    const html = render([task("<img src=x onerror=alert(1)>", { dueDate: "2026-11-30T00:00:00.000Z" })]);
    expect(cell(html, "2026-11-30")).toContain("&lt;img");
    expect(html).not.toContain("<img");
  });

  it("renders without crashing for any month, including leap day", () => {
    const html = render([task("Leap", { dueDate: "2028-02-29T00:00:00.000Z" })], { month: { year: 2028, month: 1 }, todayKey: "2028-02-29" });
    expect(cell(html, "2028-02-29")).toContain("Leap");
    expect(html).toContain("February 2028");
  });
});
