// WCAG 2.x contrast helpers, used by the token test and the site audit.
const channel = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export function luminance(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Reads `--token: #hex;` declarations out of the `:root[data-theme="..."]` blocks. */
export function readTokens(css) {
  const themes = {};
  for (const block of css.matchAll(/(:root[^{]*)\{([^}]*)\}/g)) {
    const theme = /data-theme="light"/.test(block[1]) ? "light" : "dark";
    themes[theme] = { ...(themes[theme] ?? {}) };
    for (const d of block[2].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) themes[theme][d[1]] = d[2];
  }
  return themes;
}
