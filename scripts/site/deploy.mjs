// `pnpm site:deploy`: builds the site and publishes it as the `superboard-site` Worker (static assets).
//
// Publishing is gated: the site must only go live when the owner has said so. This script refuses
// to run without an explicit approval flag, and CI only deploys when the repository variable
// SITE_DEPLOY_ENABLED is "true" (see .github/workflows/site.yml).
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const APPROVAL_FLAG = "--owner-approved";

export function checkApproval(argv = process.argv.slice(2), env = process.env) {
  if (argv.includes(APPROVAL_FLAG) || env.SITE_DEPLOY_APPROVED === "yes") return { ok: true };
  return {
    ok: false,
    message: [
      "Not publishing: putting the site online needs the owner's explicit go-ahead.",
      "",
      `When approved:  pnpm site:deploy -- ${APPROVAL_FLAG}`,
      "(needs `wrangler login` or CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID)",
    ].join("\n"),
  };
}

if (process.argv[1]?.endsWith("deploy.mjs")) {
  const approval = checkApproval();
  if (!approval.ok) {
    console.error(approval.message);
    process.exit(2);
  }
  const root = resolve(fileURLToPath(import.meta.url), "../../..");
  // The repository is public, so issue links work. The Projects board is private: it is not linked
  // unless SITE_LINK_BOARD=1 (set that only after making the project public).
  const env = { ...process.env };
  const run = (args) => spawnSync("corepack", ["pnpm", ...args], { cwd: root, stdio: "inherit", shell: true, env });
  if (run(["site:build"]).status !== 0) process.exit(1);
  process.exit(run(["exec", "wrangler", "deploy", "-c", "wrangler.site.jsonc"]).status ?? 1);
}
