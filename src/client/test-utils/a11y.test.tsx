// @vitest-environment jsdom
import "@/test-utils/setup-dom";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { a11yViolations, unnamedControls } from "./a11y";

describe("unnamedControls", () => {
  it("flags a control whose only name is a placeholder, and passes every real naming method", () => {
    const { container } = render(
      <form>
        <input placeholder="Email" />
        <label htmlFor="a">Linked</label>
        <input id="a" />
        <label>Wrapped <input /></label>
        <input aria-label="Named" />
        <span id="s">Described</span>
        <input aria-labelledby="s" />
        <select title="Titled" />
        <input type="hidden" />
        <input hidden />
      </form>,
    );
    expect(unnamedControls(container)).toEqual(['<input placeholder="Email">']);
  });

  it("a11yViolations reports a placeholder-only field even though axe itself accepts it", async () => {
    const { container } = render(<form><input placeholder="Email" /></form>);
    const found = await a11yViolations(container);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("form-control-name");
  });
});
