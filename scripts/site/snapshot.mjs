// `pnpm site:snapshot`: records numbers that can only come from running things (the test count) into
// site/data/quality.json, which is committed, so the site build needs no test run and CI stays fast.
// Re-run it when you want the site's "Where it is now" figures refreshed.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { buildPlanSnapshot, BOARD_FALLBACK } from "./plan.mjs";
import { summariseByArea } from "./quality.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function summariseVitestJson(json, root = ROOT) {
  const prefix = root.replace(/\\/g, "/").replace(/\/?$/, "/");
  const files = json.testResults.map((r) => ({
    file: r.name.replace(/\\/g, "/").replace(prefix, ""),
    tests: r.assertionResults.length,
  }));
  return {
    files: json.testResults.length,
    total: json.numTotalTests,
    passed: json.numPassedTests,
    failed: json.numFailedTests,
    areas: summariseByArea(files),
  };
}

const gh = (args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

/** Reads the delivery board with the user's own `gh` login and records it. Skipped (kept as is) if gh is unavailable. */
export function snapshotPlan(generatedAt) {
  const projects = JSON.parse(gh(["project", "list", "--owner", "decagondev", "--format", "json"])).projects;
  const project = projects.find((p) => p.title === BOARD_FALLBACK.title);
  if (!project) throw new Error(`Project "${BOARD_FALLBACK.title}" not found`);
  const list = JSON.parse(gh(["project", "item-list", String(project.number), "--owner", "decagondev", "--format", "json", "--limit", "200"]));
  return buildPlanSnapshot(list, { generatedAt, board: { title: project.title, number: project.number, url: project.url } });
}

if (process.argv[1]?.endsWith("snapshot.mjs")) {
  // The plan first: tests about the site read it, so it must be current before they run.
  const today = new Date().toISOString().slice(0, 10);
  mkdirSync(resolve(ROOT, "site/data"), { recursive: true });
  try {
    const plan = snapshotPlan(today);
    writeFileSync(resolve(ROOT, "site/data/plan.json"), JSON.stringify(plan, null, 2) + "\n");
    console.log(`Recorded ${plan.items.length} plan items from the "${plan.board.title}" board.`);
  } catch (e) {
    console.error(`Could not read the project board (${e.message.split("\n")[0]}); plan.json left unchanged.`);
  }
  const outFile = resolve(tmpdir(), `superboard-vitest-${process.pid}.json`);
  const run = spawnSync("corepack", ["pnpm", "vitest", "run", "--reporter=json", `--outputFile=${outFile}`], { cwd: ROOT, stdio: "inherit", shell: true });
  let json;
  try {
    json = JSON.parse(readFileSync(outFile, "utf8"));
  } finally {
    rmSync(outFile, { force: true });
  }
  if (run.status !== 0 || json.numFailedTests > 0) {
    console.error("Tests are failing; not recording a snapshot.");
    process.exit(1);
  }
  const quality = { generatedAt: today, ...summariseVitestJson(json) };
  mkdirSync(resolve(ROOT, "site/data"), { recursive: true });
  writeFileSync(resolve(ROOT, "site/data/quality.json"), JSON.stringify(quality, null, 2) + "\n");
  console.log(`Recorded ${quality.passed} passing tests in ${quality.files} files.`);
}
