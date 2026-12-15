/**
 * Repeatable screenshot capture for the docs and the site.
 *
 *   pnpm shots                 capture every shot in scripts/screenshots/manifest.json
 *   pnpm shots --only a,b      capture just those ids
 *   pnpm shots --list          list shots and exit
 *
 * What it does, so every run looks the same:
 *   1. builds the app and serves that production build on port 5173 against a throwaway
 *      database (.wrangler/state-shots),
 *   2. seeds the demo workspace anchored to the manifest's fixed "today",
 *   3. drives your installed Chrome (or Edge) with the browser clock frozen to that day,
 *   4. writes docs/screenshots/<id>.png and docs/screenshots/index.json.
 *
 * It needs port 5173 free (stop `pnpm dev` first) and a .dev.vars file (see .dev.vars.example).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { VIEWPORTS, frozenTime, outputName, parseArgs, pinnedDate, selectShots, validateManifest } from "./lib.mjs";
import { comparePng } from "./compare.mjs";
import { runStep } from "./steps.mjs";

const ROOT = process.cwd();
const BASE = "http://localhost:5173";
const STATE = path.join(ROOT, ".wrangler", "state-shots");
const OUT = path.join(ROOT, "docs", "screenshots");
const USERS = { ada: "ada@example.com", grace: "grace@example.com", admin: "admin@example.com" };
const PASSWORD = "Password123!"; // local demo accounts only (see scripts/dev/seed.mjs)
const isWin = process.platform === "win32";

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log("Usage: pnpm shots [--only id,id] [--list] [--reuse] [--keep-server] [--no-build]");
  process.exit(0);
}

const manifest = JSON.parse(readFileSync(path.join(ROOT, "scripts/screenshots/manifest.json"), "utf8"));
const problems = validateManifest(manifest);
if (problems.length) {
  console.error("Invalid manifest:\n - " + problems.join("\n - "));
  process.exit(1);
}
const shots = selectShots(manifest, args.only);
if (args.list) {
  for (const s of manifest.shots) console.log(`${s.id.padEnd(28)} ${s.slice}  ${s.viewport ?? "desktop"}  ${s.title}`);
  process.exit(0);
}

async function healthy() {
  try {
    const r = await fetch(`${BASE}/api/health`);
    return r.ok;
  } catch {
    return false;
  }
}

if (await healthy()) {
  console.error("Port 5173 is already serving an app. Stop `pnpm dev` first so the capture runs against its own clean database.");
  process.exit(1);
}
if (!existsSync(path.join(ROOT, ".dev.vars"))) {
  console.error("Missing .dev.vars. Copy .dev.vars.example and set BETTER_AUTH_URL=http://localhost:5173");
  process.exit(1);
}

function pnpm(cmdArgs, opts = {}) {
  return spawn(isWin ? "corepack.cmd" : "corepack", ["pnpm", ...cmdArgs], { cwd: ROOT, shell: isWin, stdio: "pipe", ...opts });
}

if (!args.reuse) rmSync(STATE, { recursive: true, force: true });
mkdirSync(STATE, { recursive: true });
mkdirSync(OUT, { recursive: true });

console.log("Preparing isolated database…");
const mig = spawnSync(isWin ? "corepack.cmd" : "corepack", ["pnpm", "exec", "wrangler", "d1", "migrations", "apply", "superboard-db", "--local", "--persist-to", STATE], { cwd: ROOT, shell: isWin, encoding: "utf8" });
if (mig.status !== 0) {
  console.error(mig.stdout, mig.stderr);
  process.exit(1);
}

if (!args.noBuild) {
  console.log("Building the app (screenshots show the production build, not the dev server)…");
  const build = spawnSync(isWin ? "corepack.cmd" : "corepack", ["pnpm", "build"], { cwd: ROOT, shell: isWin, encoding: "utf8" });
  if (build.status !== 0) {
    console.error(build.stdout, build.stderr);
    process.exit(1);
  }
}

console.log("Starting the app…");
const server = pnpm(["exec", "wrangler", "dev", "--local", "--port", "5173", "--persist-to", STATE]);
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

function stopServer() {
  if (!server.pid || server.killed) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  else server.kill("SIGTERM");
}
process.on("exit", () => !args.keepServer && stopServer());
process.on("SIGINT", () => process.exit(130));

let browser;
try {
  for (let i = 0; i < 90 && !(await healthy()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await healthy())) throw new Error("The app did not start in time.\n" + serverLog.slice(-1500));

  console.log(`Seeding the demo workspace (fixed today = ${manifest.today})…`);
  const seed = spawnSync(process.execPath, ["scripts/dev/seed.mjs", BASE], { cwd: ROOT, encoding: "utf8", env: { ...process.env, SEED_TODAY: manifest.today } });
  if (seed.status !== 0) throw new Error("Seeding failed:\n" + seed.stdout + seed.stderr);

  // A third demo account is the platform admin, so the admin screens can be shown without making the
  // everyday demo users admins (which would add an Admin badge to every other screenshot).
  {
    const headers = { "content-type": "application/json", origin: BASE };
    const up = await fetch(`${BASE}/api/auth/sign-up/email`, { method: "POST", headers, body: JSON.stringify({ name: "Site Admin", email: USERS.admin, password: PASSWORD }) });
    if (!up.ok && up.status !== 422) throw new Error(`Could not create the admin demo account (${up.status})`);
    const promoted = spawnSync(process.execPath, ["scripts/admin/promote.mjs", USERS.admin, "--persist-to", STATE], { cwd: ROOT, encoding: "utf8" });
    if (promoted.status !== 0) throw new Error("Could not promote the admin demo account:\n" + promoted.stdout + promoted.stderr);
  }

  const channel = ["chrome", "msedge"].find((c) => {
    const exe = { chrome: ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"], msedge: ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/microsoft-edge", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"] }[c];
    return exe.some((p) => existsSync(p));
  });
  if (!channel) throw new Error("Neither Chrome nor Edge was found. Install one, or set up Playwright's own browser.");
  console.log(`Launching ${channel}…`);
  browser = await chromium.launch({ channel, headless: true });

  // Warm-up: a cold Vite server optimises dependencies on its first page load, which can reload the
  // page mid-capture. Load the app once (and wait for the dust to settle) before any real shot.
  {
    const warm = await browser.newPage();
    await warm.goto(BASE, { waitUntil: "networkidle" });
    await warm.waitForTimeout(2500);
    await warm.goto(BASE, { waitUntil: "networkidle" });
    await warm.close();
  }

  const time = frozenTime(manifest);
  const written = [];
  const sessions = new Map(); // user -> logged-in cookie jar, reused across shots

  async function contextFor(shot) {
    const vp = VIEWPORTS[shot.viewport ?? "desktop"];
    const context = await browser.newContext({
      viewport: vp,
      deviceScaleFactor: shot.scale ?? 1,
      colorScheme: shot.theme ?? "dark",
      reducedMotion: "reduce",
      locale: "en-US",
      timezoneId: "UTC",
    });
    if (shot.auth !== false) {
      const user = shot.as ?? "ada";
      if (!sessions.has(user)) {
        const res = await context.request.post(`${BASE}/api/auth/sign-in/email`, {
          headers: { origin: BASE, "content-type": "application/json" },
          data: { email: USERS[user], password: PASSWORD },
        });
        if (!res.ok()) throw new Error(`Sign-in failed for ${user}: ${res.status()}`);
        sessions.set(user, await context.storageState());
      } else {
        await context.addCookies(sessions.get(user).cookies);
      }
    }
    return context;
  }

  for (const shot of shots) {
    const context = await contextFor(shot);
    const page = await context.newPage();
    await page.clock.setFixedTime(time);
    const setViewport = (name) => page.setViewportSize(VIEWPORTS[name]);
    let companion = null;
    try {
      // A second window as another user (for real-time shots): open it first, then let it act after
      // the main window has loaded, and finally wait in the main window for the effect to arrive.
      if (shot.companion) {
        const cctx = await contextFor({ ...shot, as: shot.companion.as });
        const cpage = await cctx.newPage();
        await cpage.clock.setFixedTime(time);
        companion = { context: cctx, page: cpage };
        for (const step of shot.companion.setup) await runStep(cpage, step, { baseUrl: BASE, pinnedDate: pinnedDate(manifest), setViewport: (n) => cpage.setViewportSize(VIEWPORTS[n]) });
      }
      for (const step of shot.steps) await runStep(page, step, { baseUrl: BASE, pinnedDate: pinnedDate(manifest), setViewport });
      if (companion) {
        for (const step of shot.companion.act) await runStep(companion.page, step, { baseUrl: BASE, pinnedDate: pinnedDate(manifest), setViewport: () => {} });
        for (const step of shot.then) await runStep(page, step, { baseUrl: BASE, pinnedDate: pinnedDate(manifest), setViewport });
      }
      await page.evaluate(async () => {
        await document.fonts.ready;
        document.activeElement instanceof HTMLElement && document.activeElement.blur(); // no stray caret/focus ring
      });
      await page.waitForTimeout(400); // let transitions settle
      const file = path.join(OUT, outputName(shot));
      const take = () => (shot.clip ? page.locator(shot.clip).first().screenshot() : page.screenshot({ fullPage: shot.fullPage === true }));
      // Keep capturing until two consecutive frames are byte-identical, so a one-frame rendering
      // flicker (an anti-aliased dot, a caret) can never be written to disk.
      let frame = await take();
      let stable = false;
      for (let attempt = 0; attempt < 6 && !stable; attempt++) {
        await page.waitForTimeout(120);
        const next = await take();
        stable = next.equals(frame);
        frame = next;
      }
      if (!stable) console.warn(`  ! ${shot.id}: page never settled; wrote the last frame`);
      // Keep the committed image when the new one is visually the same, so re-running the tool
      // does not churn git with anti-aliasing noise.
      let status = "written";
      if (existsSync(file)) {
        const cmp = comparePng(readFileSync(file), frame);
        if (cmp.same) status = cmp.diffPixels === 0 ? "identical" : `unchanged (${cmp.diffPixels}px noise)`;
      }
      if (status === "written") writeFileSync(file, frame);
      written.push({ id: shot.id, file: `docs/screenshots/${outputName(shot)}`, title: shot.title, caption: shot.caption, slice: shot.slice, viewport: shot.viewport ?? "desktop", theme: shot.theme ?? "dark" });
      console.log(`  ✓ ${shot.id} · ${status}`);
    } catch (err) {
      throw new Error(`Shot "${shot.id}" failed: ${err.message}`);
    } finally {
      await page.mouse.up().catch(() => {});
      await companion?.context.close();
      await context.close();
    }
  }

  // index.json always describes the whole manifest, so a partial run keeps earlier entries.
  const indexPath = path.join(OUT, "index.json");
  const previous = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")).shots : [];
  const byId = new Map(previous.map((s) => [s.id, s]));
  for (const w of written) byId.set(w.id, w);
  const ordered = manifest.shots.map((s) => byId.get(s.id)).filter(Boolean);
  writeFileSync(indexPath, JSON.stringify({ today: manifest.today, shots: ordered }, null, 2) + "\n");
  console.log(`Done: ${written.length} screenshot(s) written to docs/screenshots/`);
} catch (err) {
  console.error(String(err.message ?? err));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (!args.keepServer) stopServer();
}
