import { existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const pnpmBin = process.platform === "win32" ? "corepack.cmd" : "corepack";

function runStep(name, args) {
  console.log(`\n=== [EVAL GATE] ${name} ===`);
  const res = spawnSync(pnpmBin, ["pnpm", ...args], {
    cwd: root,
    stdio: "pipe",
    encoding: "utf-8",
    shell: process.platform === "win32",
  });
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  if (res.status !== 0) {
    throw new Error(`Eval gate failed at step "${name}" (exit ${res.status})`);
  }
  return res.stdout ?? "";
}

function main() {
  runStep("Typecheck (Client + Worker + Shared)", ["typecheck"]);

  const jsonReportPath = path.join(root, ".vitest-eval-report.json");
  if (existsSync(jsonReportPath)) rmSync(jsonReportPath);

  try {
    runStep("Vitest Unit, Integration, Regression & Smoke Suite", [
      "exec",
      "vitest",
      "run",
      "--reporter=default",
      "--reporter=json",
      `--outputFile=${jsonReportPath}`,
    ]);

    const reportRaw = spawnSync(
      "node",
      [
        "-e",
        `const r = JSON.parse(require('fs').readFileSync(${JSON.stringify(jsonReportPath)}, 'utf8'));
         if (!r.success || r.numFailedTests > 0 || r.numPendingTests > 0 || r.numTodoTests > 0 || r.numPassedTests < 1) {
           console.error('Eval gate test assertion failed:', {
             success: r.success,
             passed: r.numPassedTests,
             failed: r.numFailedTests,
             pending: r.numPendingTests,
             todo: r.numTodoTests
           });
           process.exit(1);
         }
         console.log('Verified test metrics:', {
           suites: r.numPassedTestSuites,
           passed: r.numPassedTests,
           failed: r.numFailedTests,
           skipped: r.numPendingTests
         });`,
      ],
      { cwd: root, stdio: "inherit" }
    );
    if (reportRaw.status !== 0) {
      throw new Error("Vitest JSON eval metrics check failed");
    }
  } finally {
    if (existsSync(jsonReportPath)) rmSync(jsonReportPath);
  }

  runStep("Production Worker + Client Build", ["build"]);

  const requiredArtifacts = [
    "dist/superboard/index.js",
    "dist/superboard/wrangler.json",
    "dist/client/index.html",
  ];
  for (const rel of requiredArtifacts) {
    const abs = path.join(root, rel);
    if (!existsSync(abs)) {
      throw new Error(`Missing build artifact: ${rel}`);
    }
  }
  console.log("\n=== [EVAL GATE] ALL GATES PASSED ===");
}

main();
