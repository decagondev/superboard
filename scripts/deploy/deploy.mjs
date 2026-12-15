// `pnpm run deploy`: build, then deploy the app Worker with Wrangler.
//
//   pnpm run deploy                       build + deploy, attachments stored in D1 (the default)
//   pnpm run deploy -- --storage r2       store attachments in R2 instead (needs R2 enabled and the bucket created)
//   pnpm run deploy -- --dry-run          build + show what would be deployed (any other flag goes to `wrangler deploy`)
//
// Attachment storage is chosen here, at deploy time, by setting the ATTACHMENT_STORAGE variable on the
// *built* config. Cloudflare needs a payment method on file to enable R2, so the default is D1, which
// needs nothing extra. The R2 binding stays in wrangler.jsonc so local dev, the screenshot tool and
// the smoke tests can use a simulated bucket; this script leaves it out of the deployed config unless
// R2 is both chosen and the bucket exists. Files already stored stay readable from whichever backend
// holds them (each attachment records its own), as long as that backend is still available.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const STORAGE_KINDS = ["d1", "r2"];

/** Reads `--storage d1|r2` (or `--storage=r2`) and returns the remaining arguments for Wrangler. */
export function parseArgs(argv) {
  const rest = [];
  let storage = "d1";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") continue;
    if (a === "--storage") storage = argv[++i] ?? "";
    else if (a.startsWith("--storage=")) storage = a.slice("--storage=".length);
    else rest.push(a);
  }
  if (!STORAGE_KINDS.includes(storage)) {
    throw new Error(`--storage must be one of: ${STORAGE_KINDS.join(", ")} (got "${storage}")`);
  }
  return { storage, wranglerArgs: rest };
}

/** Keep an R2 binding only if the bucket list succeeded and names its bucket. */
export function keepR2Binding(listResult, bucketName) {
  if (listResult.status !== 0) return false;
  return new RegExp(`(^|\\s)name:\\s+${bucketName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`, "m").test(listResult.stdout);
}

/** Returns a copy of a built Wrangler config without the R2 bindings whose buckets are not wanted. */
export function withoutMissingBuckets(config, existingBuckets) {
  const have = new Set(existingBuckets);
  return { ...config, r2_buckets: (config.r2_buckets ?? []).filter((b) => have.has(b.bucket_name)) };
}

/**
 * The deployed configuration for a storage choice. d1: no R2 binding. r2: keep the bindings whose
 * buckets exist, and fail loudly if none do (deploying "r2" with no bucket would only give 503s).
 */
export function configForStorage(config, storage, existingBuckets) {
  const vars = { ...(config.vars ?? {}), ATTACHMENT_STORAGE: storage };
  if (storage === "d1") return { ...config, vars, r2_buckets: [] };
  const next = { ...withoutMissingBuckets(config, existingBuckets), vars };
  if (next.r2_buckets.length === 0) {
    throw new Error(
      "--storage r2 needs R2 enabled on the account (it requires a payment method) and the bucket created: " +
        "`wrangler r2 bucket create superboard-attachments`. Deploy without --storage to use D1.",
    );
  }
  return next;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const run = (cmd, opts = {}) => spawnSync("corepack", ["pnpm", ...cmd], { cwd: root, shell: true, encoding: "utf8", ...opts });

  const build = run(["build"], { stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);

  const redirect = JSON.parse(readFileSync(resolve(root, ".wrangler/deploy/config.json"), "utf8"));
  const builtPath = resolve(root, ".wrangler/deploy", redirect.configPath);
  const built = JSON.parse(readFileSync(builtPath, "utf8"));

  let existing = [];
  if (args.storage === "r2") {
    const list = run(["exec", "wrangler", "r2", "bucket", "list"], { env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
    existing = (built.r2_buckets ?? []).map((b) => b.bucket_name).filter((n) => keepR2Binding(list, n));
  }
  let final;
  try {
    final = configForStorage(built, args.storage, existing);
  } catch (e) {
    console.error(`\n${e.message}`);
    process.exit(1);
  }
  writeFileSync(builtPath, JSON.stringify(final, null, 2));
  console.log(`\nAttachment storage: ${args.storage}${args.storage === "r2" ? ` (bucket ${final.r2_buckets.map((b) => b.bucket_name).join(", ")})` : " (in the database; no R2 needed)"}\n`);

  const deploy = run(["exec", "wrangler", "deploy", ...args.wranglerArgs], { stdio: "inherit" });
  process.exit(deploy.status ?? 1);
}

if (process.argv[1]?.endsWith("deploy.mjs") && process.argv[1].includes("scripts")) main();
