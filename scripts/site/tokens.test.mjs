import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contrast, readTokens } from "./contrast.mjs";

const css = readFileSync(resolve(__dirname, "../../site/assets/site.css"), "utf8");
const themes = readTokens(css);

describe("design tokens", () => {
  it("defines both themes", () => {
    expect(Object.keys(themes).sort()).toEqual(["dark", "light"]);
  });

  it("matches the app's palette in the dark theme (slate canvas, sky accent)", () => {
    expect(themes.dark.bg).toBe("#020617"); // slate-950, the app shell
    expect(themes.dark.surface).toBe("#0f172a"); // slate-900
    expect(themes.dark.accent).toBe("#38bdf8"); // sky-400, the app's focus ring and links
  });

  // Every pairing the stylesheet actually uses for readable text.
  const PAIRS = [
    ["text", "bg"], ["text", "surface"], ["text", "surface-2"],
    ["muted", "bg"], ["muted", "surface"], ["muted", "surface-2"],
    ["accent", "bg"], ["accent", "surface"], ["accent", "code-bg"],
    ["on-accent", "accent-strong"],
    ["ok", "surface"], ["warn", "surface"], ["bad", "surface"],
    ["text", "code-bg"],
  ];
  for (const theme of ["dark", "light"]) {
    for (const [fg, bg] of PAIRS) {
      it(`${theme}: ${fg} on ${bg} meets WCAG AA (4.5:1)`, () => {
        expect(contrast(themes[theme][fg], themes[theme][bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("contrast() matches known values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });
});
