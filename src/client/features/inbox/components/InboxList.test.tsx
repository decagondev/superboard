import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { InboxList } from "./InboxList";
import type { InboxData, InboxItem } from "../hooks/useMyTasks";

const item = (id: string, over: Partial<InboxItem> = {}): InboxItem => ({
  id,
  boardId: "b1",
  listId: "l1",
  title: id,
  priority: "medium",
  dueDate: null,
  isCompleted: false,
  boardName: "Platform",
  boardColor: "#3b82f6",
  workspaceId: "w1",
  workspaceName: "Acme",
  listTitle: "Doing",
  ...over,
});

const data = (groups: Partial<InboxData["groups"]>): InboxData => {
  const full = { overdue: [], today: [], upcoming: [], noDate: [], ...groups };
  return { today: "2026-12-14", total: Object.values(full).flat().length, groups: full };
};
const render = (d: InboxData, selectedId?: string | null) =>
  renderToStaticMarkup(<InboxList data={d} onOpen={() => {}} selectedId={selectedId} />);

describe("InboxList (S21)", () => {
  it("renders groups in Overdue, Today, Upcoming, No date order and hides empty ones", () => {
    const html = render(
      data({
        noDate: [item("n1")],
        overdue: [item("o1", { dueDate: "2026-12-01T00:00:00.000Z", priority: "urgent" })],
        upcoming: [item("u1", { dueDate: "2026-12-20T00:00:00.000Z" })],
      })
    );
    const order = ["inbox-overdue", "inbox-upcoming", "inbox-noDate"].map((id) => html.indexOf(id));
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain("inbox-today");
    expect(html).toContain(">Overdue<");
    expect(html).toContain("urgent");
  });

  it("shows board, list and counts so a task can be recognised without opening it", () => {
    const html = render(data({ today: [item("t1"), item("t2")] }));
    expect(html).toContain("Platform · Doing");
    expect(html).toContain("#3b82f6");
    expect(html.match(/data-testid="inbox-item"/g)).toHaveLength(2);
    expect(html).toMatch(/Today<span[^>]*>2<\/span>/);
  });

  it("shows an all-caught-up state when nothing is assigned", () => {
    const html = render(data({}));
    expect(html).toContain('data-testid="inbox-empty"');
    expect(html).not.toContain('data-testid="inbox"');
  });

  it("highlights the open task so the user keeps their place, and escapes hostile text", () => {
    const html = render(
      data({ today: [item("t1"), item("<img src=x onerror=alert(1)>", { boardName: "<script>x</script>" })] }),
      "t1"
    );
    const selected = html.slice(html.indexOf("bg-sky-500/10") - 120, html.indexOf("bg-sky-500/10") + 200);
    expect(selected).toContain("t1");
    expect(html.match(/bg-sky-500\/10/g)).toHaveLength(1);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });
});
