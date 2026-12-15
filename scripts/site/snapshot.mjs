// `pnpm site:snapshot`: records numbers that can only come from running things (the test count) into
// site/data/quality.json, which is committed, so the site build needs no test run and CI stays fast.
// Re-run it when you want the site's "Where it is now" figures refreshed.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function summariseVitestJson(json) {
  return {
    files: json.testResults.length,
    total: json.numTotalTests,
    passed: json.numPassedTests,
    failed: json.numFailedTests,
  };
}

if (process.argv[1]?.endsWith("snapshot.mjs")) {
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
  const quality = { generatedAt: new Date().toISOString().slice(0, 10), ...summariseVitestJson(json) };
  mkdirSync(resolve(ROOT, "site/data"), { recursive: true });
  writeFileSync(resolve(ROOT, "site/data/quality.json"), JSON.stringify(quality, null, 2) + "\n");
  console.log(`Recorded ${quality.passed} passing tests in ${quality.files} files.`);
}
