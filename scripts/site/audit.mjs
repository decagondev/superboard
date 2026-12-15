// `pnpm site:audit`: a real-browser check of the built site. Runs axe (including colour contrast,
// which jsdom cannot) on every page in both themes, then exercises theme toggle and search.
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { ROOT, buildSite } from "./build.mjs";
import { serve } from "./dev.mjs";

const require = createRequire(import.meta.url);
const axeSource = require("axe-core").source;
const PORT = Number(process.env.AUDIT_PORT || 4399);
const base = `http://localhost:${PORT}`;

async function launch() {
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {}
  }
  throw new Error("Neither Chrome nor Edge could be launched.");
}

const failures = [];
const check = (ok, what) => {
  console.log(`  ${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures.push(what);
};

const { pages } = buildSite({ root: ROOT, outDir: `${ROOT}/site-dist` });
const server = serve(PORT);
const browser = await launch();
try {
  for (const theme of ["dark", "light"]) {
    for (const width of [1280, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      await ctx.addInitScript((t) => localStorage.setItem("superboard_site_theme", t), theme);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      console.log(`\n${theme} @ ${width}px`);
      for (const p of pages) {
        await page.goto(base + p.path, { waitUntil: "networkidle" });
        await page.evaluate(axeSource); // via CDP, so the site's Content-Security-Policy stays in force for the page itself
        const result = await page.evaluate(() => axe.run(document));
        const bad = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
        check(bad.length === 0, `${p.path} axe${bad.length ? " -> " + bad.join("; ") : ""}`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(overflow <= 0, `${p.path} no horizontal page overflow (${overflow}px)`);
        if (width >= 1280) {
          const header = await page.evaluate(() => document.querySelector(".site-header").getBoundingClientRect().height);
          check(header <= 70, `${p.path} header fits on one row at ${width}px (${Math.round(header)}px tall)`);
        }
      }
      check(errors.length === 0, `no console or page errors${errors.length ? ": " + errors[0] : ""}`);
      await ctx.close();
    }
  }

  console.log("\nBehaviour");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "networkidle" });
  check((await page.getAttribute("html", "data-theme")) === "dark", "defaults to the dark theme");
  await page.click("#theme-toggle");
  check((await page.getAttribute("html", "data-theme")) === "light", "toggle switches to light");
  await page.reload({ waitUntil: "networkidle" });
  check((await page.getAttribute("html", "data-theme")) === "light", "theme choice persists across reloads");
  await page.keyboard.press("/");
  check(await page.locator("#search-dialog").evaluate((d) => d.open), "pressing / opens search");
  check(await page.locator("#search-input").evaluate((i) => i === document.activeElement), "search input is focused");
  await page.keyboard.type("kanban");
  await page.waitForSelector("#search-results a");
  check((await page.locator("#search-results a").count()) > 0, "typing shows results");
  await page.keyboard.press("ArrowDown");
  check(await page.locator("#search-results a").first().evaluate((a) => a === document.activeElement), "ArrowDown moves into the results");
  await page.keyboard.press("Escape");
  check(!(await page.locator("#search-dialog").evaluate((d) => d.open)), "Escape closes search");
  await page.click("#search-open");
  await page.keyboard.press("Escape");
  check(await page.locator("#search-open").evaluate((b) => b === document.activeElement), "focus returns to the Search button when it opened the dialog");
  await page.goto(base + "/bugs/", { waitUntil: "networkidle" });
  check(await page.locator("[data-filter-root]").isVisible(), "bug filters appear once JavaScript runs");
  const total = await page.locator("[data-filter-table] tbody tr").count();
  await page.uncheck('input[name="severity"][value="P0"]');
  const visibleRows = await page.locator("[data-filter-table] tbody tr:visible").count();
  check(visibleRows < total && visibleRows > 0, `unchecking P0 hides P0 rows (${visibleRows} of ${total} shown)`);
  check((await page.locator("[data-filter-count]").textContent()) === `Showing ${visibleRows} of ${total}`, "filter count text matches");
  await page.goto(base + "/bugs/#bug-003", { waitUntil: "networkidle" });
  check(await page.locator("#bug-003").isVisible(), "deep link to a bug scrolls to it");
  await page.goto(base + "/devlog/", { waitUntil: "networkidle" });
  await page.click(".entry-card a >> nth=0");
  check(/\/devlog\/entry-\d+\/$/.test(page.url()), "an index card opens its post");
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll site audit checks passed.");
