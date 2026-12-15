// `pnpm run deploy`: build, then deploy the app Worker with Wrangler.
//
// Cloudflare needs a payment method on file to enable R2 (even for its free tier), and a deploy
// that binds a bucket that does not exist fails. To keep deployment zero-friction, the R2 binding
// stays in wrangler.jsonc (so local dev, the screenshot tool and the smoke tests keep working),
// and this script leaves it out of the *built* config when the account has no such bucket. The
// Worker then runs with attachments off (their endpoints answer 503) and gains them automatically
// on the first deploy after the bucket exists.
//
//   pnpm run deploy            build + deploy
//   pnpm run deploy -- --dry-run   build + show what would be deployed
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Keep an R2 binding only if the bucket list succeeded and names its bucket. */
export function keepR2Binding(listResult, bucketName) {
  if (listResult.status !== 0) return false;
  return new RegExp(`(^|\\s)name:\\s+${bucketName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`, "m").test(listResult.stdout);
}

/** Returns a copy of a built Wrangler config without the R2 bindings whose buckets do not exist. */
export function withoutMissingBuckets(config, existingBuckets) {
  const have = new Set(existingBuckets);
  return { ...config, r2_buckets: (config.r2_buckets ?? []).filter((b) => have.has(b.bucket_name)) };
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const run = (args, opts = {}) => spawnSync("corepack", ["pnpm", ...args], { cwd: root, shell: true, encoding: "utf8", ...opts });

  const build = run(["build"], { stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);

  const redirect = JSON.parse(readFileSync(resolve(root, ".wrangler/deploy/config.json"), "utf8"));
  const builtPath = resolve(root, ".wrangler/deploy", redirect.configPath);
  const built = JSON.parse(readFileSync(builtPath, "utf8"));

  if ((built.r2_buckets ?? []).length) {
    const list = run(["exec", "wrangler", "r2", "bucket", "list"], { env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
    const existing = (built.r2_buckets ?? []).map((b) => b.bucket_name).filter((n) => keepR2Binding(list, n));
    const trimmed = withoutMissingBuckets(built, existing);
    const dropped = built.r2_buckets.filter((b) => !existing.includes(b.bucket_name)).map((b) => b.bucket_name);
    if (dropped.length) {
      writeFileSync(builtPath, JSON.stringify(trimmed, null, 2));
      console.log(`\nNote: R2 bucket(s) not available on this account (${dropped.join(", ")}): deploying without attachments.`);
      console.log("Enable R2 (needs a payment method), create the bucket, and deploy again to turn them on. See docs/DEPLOYMENT.md.\n");
    }
  }

  const deploy = run(["exec", "wrangler", "deploy", ...process.argv.slice(2).filter((a) => a !== "--")], { stdio: "inherit" });
  process.exit(deploy.status ?? 1);
}

if (process.argv[1]?.endsWith("deploy.mjs") && process.argv[1].includes("scripts")) main();
