import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FilterBar } from "./FilterBar";
import { EMPTY_FILTERS, type TaskFilters } from "../lib/filter";

const base = {
  onChange: () => {},
  onClear: () => {},
  members: [{ userId: "u1", name: "Ada Lovelace" }],
  labels: [{ id: "l1", boardId: "b", name: "Bug", color: "#ef4444" }],
  visibleCount: 2,
  totalCount: 4,
};
const render = (filters: TaskFilters) => renderToStaticMarkup(<FilterBar {...base} filters={filters} />);

describe("FilterBar (S18)", () => {
  it("hides Clear all and the summary when no filter is active", () => {
    const html = render(EMPTY_FILTERS);
    expect(html).not.toContain("Clear all");
    expect(html).not.toContain("filter-summary");
    expect(html).toContain('aria-label="Search cards"');
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("Assigned to me");
  });

  it("shows Clear all, the result count and pressed state when filters are active", () => {
    const html = render({ q: "bug", assignee: "me", labels: ["l1"], priorities: ["urgent"] });
    expect(html).toContain("Clear all");
    expect(html).toContain("Showing 2 of 4 cards");
    expect(html).toContain("4 filters active");
    expect(html).toMatch(/aria-pressed="true"[^>]*>urgent|>urgent<\/button>/);
    expect(html).toContain('value="bug"');
  });

  it("uses singular wording for one filter and escapes hostile member names", () => {
    expect(render({ ...EMPTY_FILTERS, q: "x" })).toContain("1 filter active");
    const bad = renderToStaticMarkup(
      <FilterBar {...base} filters={EMPTY_FILTERS} members={[{ userId: "u", name: "<img src=x>" }]} />
    );
    expect(bad).not.toContain("<img");
  });
});
