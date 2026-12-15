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
  const found = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help}\n   ${v.nodes.map((n) => n.html.slice(0, 140)).join("\n   ")}`
  );
  const unnamed = unnamedControls(container);
  if (unnamed.length) {
    found.push(`form-control-name: a form control needs a real label (aria-label, aria-labelledby or <label>), not just a placeholder\n   ${unnamed.join("\n   ")}`);
  }
  return found;
}

/**
 * Form controls with no accessible name other than a placeholder. axe accepts a placeholder as a
 * name, but it vanishes as soon as the user types and many screen readers do not announce it, so
 * every control must have a label, an aria-label or an aria-labelledby.
 */
export function unnamedControls(container: Element): string[] {
  const out: string[] = [];
  for (const el of container.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([hidden]), select:not([hidden]), textarea:not([hidden])")) {
    const labelled = (el.labels?.length ?? 0) > 0 || el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby") || el.hasAttribute("title");
    if (!labelled) out.push(el.outerHTML.slice(0, 140));
  }
  return out;
}
