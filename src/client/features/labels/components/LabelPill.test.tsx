import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LabelPill } from "./LabelPill";
import { LabelPicker } from "./LabelPicker";

const labels = [
  { id: "1", boardId: "b", name: "Bug", color: "#ef4444" },
  { id: "2", boardId: "b", name: "<img src=x onerror=alert(1)>", color: "#3b82f6" },
];

describe("labels UI (S15)", () => {
  it("renders a colour-coded pill with the label colour", () => {
    const html = renderToStaticMarkup(<LabelPill label={labels[0]} />);
    expect(html).toContain("Bug");
    expect(html).toContain("#ef4444");
    expect(html).toContain('data-testid="label-pill"');
  });

  it("escapes hostile label names", () => {
    const html = renderToStaticMarkup(<LabelPill label={labels[1]} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("shows which labels are selected on the picker", () => {
    const html = renderToStaticMarkup(
      <LabelPicker
        labels={labels}
        selectedIds={["1"]}
        onToggle={() => {}}
        onCreate={async () => {}}
        onUpdate={() => {}}
        onDelete={() => {}}
      />
    );
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Label Bug"|aria-label="Label Bug"[^>]*aria-checked="true"/);
    expect(html).toMatch(/aria-checked="false"[^>]*aria-label="Label &lt;img|aria-label="Label &lt;img[^>]*aria-checked="false"/);
  });
});
