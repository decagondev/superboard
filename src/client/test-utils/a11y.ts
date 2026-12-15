import axe from "axe-core";

/**
 * Runs axe-core over a rendered subtree and returns readable violations.
 *
 * jsdom has no layout engine or rendering, so `color-contrast` cannot be evaluated and is
 * disabled (contrast must be checked in a real browser). `region` is disabled because component
 * tests render fragments, not whole pages with landmarks.
 */
export async function a11yViolations(container: Element): Promise<string[]> {
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
      region: { enabled: false },
    },
  });
  return results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n   ${v.nodes.map((n) => n.html.slice(0, 140)).join("\n   ")}`
  );
}
