// `pnpm admin:promote <email>`: make an account a platform admin (or back to a normal user), by
// editing the database directly. This is the only way to create the first admin: no code path in
// the app grants admin automatically, and a sign-up can never set its own role.
//
//   pnpm admin:promote ada@example.com                 the local database (wrangler dev)
//   pnpm admin:promote ada@example.com --remote        the live database
//   pnpm admin:promote ada@example.com --demote        make them a normal user again
//   pnpm admin:promote ada@example.com --dry-run       print the SQL, change nothing
//   pnpm admin:promote ada@example.com --persist-to DIR  use a local database kept in DIR (as `wrangler dev --persist-to`)
//
// The account must already exist (sign up first). The email is validated against a strict pattern
// before it goes anywhere near SQL, and an unknown email is refused rather than ignored.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DB_NAME = "superboard-db";
/** Conservative: no whitespace, quotes, semicolons, backslashes or SQL comment characters can get through. */
export const EMAIL_PATTERN = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;

export function parseArgs(argv) {
  const out = { email: null, remote: false, demote: false, dryRun: false, persistTo: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") continue;
    else if (a === "--persist-to") out.persistTo = argv[++i] ?? "";
    else if (a === "--remote") out.remote = true;
    else if (a === "--demote") out.demote = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a.startsWith("--")) throw new Error(`Unknown option ${a}`);
    else if (out.email === null) out.email = a;
    else throw new Error(`Unexpected extra argument "${a}": give one email address`);
  }
  if (!out.email) throw new Error("Usage: pnpm admin:promote <email> [--remote] [--demote] [--dry-run] [--persist-to DIR]");
  if (out.persistTo === "") throw new Error("--persist-to needs a directory");
  if (out.persistTo && out.remote) throw new Error("--persist-to is for the local database; it cannot be combined with --remote");
  if (!EMAIL_PATTERN.test(out.email)) throw new Error(`"${out.email}" does not look like an email address`);
  out.email = out.email.toLowerCase(); // Better Auth stores emails lower-cased
  return out;
}

export const roleFor = (demote) => (demote ? "user" : "admin");

/** The email has already passed EMAIL_PATTERN, which excludes quotes, so plain interpolation is safe; the pattern is the defence. */
export function lookupSql(email) {
  if (!EMAIL_PATTERN.test(email)) throw new Error("Refusing to build SQL for an invalid email");
  return `SELECT id, email, role, disabled FROM users WHERE email = '${email}'`;
}
export function updateSql(email, role) {
  if (!EMAIL_PATTERN.test(email)) throw new Error("Refusing to build SQL for an invalid email");
  if (role !== "admin" && role !== "user") throw new Error("Role must be admin or user");
  return `UPDATE users SET role = '${role}' WHERE email = '${email}'`;
}

function d1(root, sql, remote, persistTo) {
  // Run Wrangler's own entry point with Node: no shell, so the SQL is passed as one argument and
  // cannot be re-interpreted by a shell, and it works the same on Windows and Unix.
  const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
  const args = [wrangler, "d1", "execute", DB_NAME, remote ? "--remote" : "--local", "--json", "--command", sql];
  if (remote) args.push("--yes");
  if (persistTo) args.push("--persist-to", persistTo);
  const res = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
  if (res.error) throw new Error(`Could not run wrangler: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`wrangler failed: ${(res.stderr || res.stdout || "no output").trim().split("\n").slice(-3).join(" ")}`);
  const start = res.stdout.indexOf("[");
  if (start < 0) throw new Error("wrangler returned no JSON; is the database migrated?");
  return JSON.parse(res.stdout.slice(start))[0]?.results ?? [];
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const role = roleFor(args.demote);
  const target = args.remote ? "the LIVE database" : "the local database";
  if (args.dryRun) {
    console.log(`-- ${target}\n${lookupSql(args.email)};\n${updateSql(args.email, role)};`);
    return;
  }
  try {
    const [user] = d1(root, lookupSql(args.email), args.remote, args.persistTo);
    if (!user) {
      console.error(`No account with the email ${args.email} in ${target}. Sign up first, then run this again.`);
      process.exit(1);
    }
    if (user.role === role) {
      console.log(`${args.email} is already ${role === "admin" ? "an admin" : "a normal user"} in ${target}. Nothing to do.`);
      return;
    }
    d1(root, updateSql(args.email, role), args.remote, args.persistTo);
    const [after] = d1(root, lookupSql(args.email), args.remote, args.persistTo);
    if (after?.role !== role) throw new Error("The role did not change; check the database");
    console.log(`${args.email} is now ${role === "admin" ? "an admin" : "a normal user"} in ${target}.`);
    if (user.disabled) console.log("Note: this account is disabled, so it still cannot sign in.");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

if (process.argv[1]?.endsWith("promote.mjs") && process.argv[1].includes("scripts")) main();
