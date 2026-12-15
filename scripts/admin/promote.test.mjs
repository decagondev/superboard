import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EMAIL_PATTERN, lookupSql, parseArgs, roleFor, updateSql } from "./promote.mjs";

const ROOT = resolve(__dirname, "../..");

describe("parseArgs", () => {
  it("reads the email and the flags, and lower-cases the email", () => {
    expect(parseArgs(["Ada@Example.com"])).toEqual({ email: "ada@example.com", remote: false, demote: false, dryRun: false, persistTo: null });
    expect(parseArgs(["--", "a@b.co", "--remote", "--demote", "--dry-run"])).toEqual({ email: "a@b.co", remote: true, demote: true, dryRun: true, persistTo: null });
  });
  it("takes --persist-to for a local database, but never together with --remote", () => {
    expect(parseArgs(["a@b.co", "--persist-to", ".wrangler/state-x"]).persistTo).toBe(".wrangler/state-x");
    expect(() => parseArgs(["a@b.co", "--persist-to"])).toThrow(/needs a directory/);
    expect(() => parseArgs(["a@b.co", "--persist-to", "x", "--remote"])).toThrow(/cannot be combined/);
  });
  it("refuses a missing email, an extra argument and an unknown flag", () => {
    expect(() => parseArgs([])).toThrow(/Usage/);
    expect(() => parseArgs(["a@b.co", "c@d.co"])).toThrow(/one email/);
    expect(() => parseArgs(["a@b.co", "--force"])).toThrow(/Unknown option/);
  });
  it("refuses anything that does not look like an email address", () => {
    for (const bad of ["ada", "ada@", "@example.com", "ada@example", "a b@example.com"]) expect(() => parseArgs([bad]), bad).toThrow(/does not look like/);
  });
});

describe("SQL", () => {
  it("builds exactly the statements it should", () => {
    expect(lookupSql("ada@example.com")).toBe("SELECT id, email, role, disabled FROM users WHERE email = 'ada@example.com'");
    expect(updateSql("ada@example.com", "admin")).toBe("UPDATE users SET role = 'admin' WHERE email = 'ada@example.com'");
    expect(roleFor(false)).toBe("admin");
    expect(roleFor(true)).toBe("user");
  });
  it("cannot be talked into SQL injection: quotes, semicolons, comments and whitespace never pass the email pattern", () => {
    const attacks = [
      "x@example.com' OR '1'='1",
      "x@example.com'; DROP TABLE users; --",
      "x@example.com\"; DELETE FROM users;",
      "x'--@example.com",
      "x@example.com;",
      "x@exa mple.com",
      "x@example.com\\",
      "x@example.com/*",
    ];
    for (const a of attacks) {
      expect(EMAIL_PATTERN.test(a), a).toBe(false);
      expect(() => parseArgs([a]), a).toThrow();
      expect(() => lookupSql(a), a).toThrow(/invalid email/);
      expect(() => updateSql(a, "admin"), a).toThrow(/invalid email/);
    }
  });
  it("only ever sets a known role", () => {
    for (const r of ["root", "ADMIN", "admin'; --", ""]) expect(() => updateSql("a@b.co", r)).toThrow(/admin or user/);
  });
});

describe("the command", () => {
  it("--dry-run prints the statements and touches nothing", () => {
    const run = spawnSync(process.execPath, ["scripts/admin/promote.mjs", "ada@example.com", "--dry-run", "--remote"], { cwd: ROOT, encoding: "utf8" });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("LIVE database");
    expect(run.stdout).toContain("UPDATE users SET role = 'admin' WHERE email = 'ada@example.com'");
  });
  it("exits 2 with usage on bad input, without running wrangler", () => {
    const run = spawnSync(process.execPath, ["scripts/admin/promote.mjs", "not-an-email"], { cwd: ROOT, encoding: "utf8" });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("does not look like an email");
  });
  it("is wired to `pnpm admin:promote`", () => {
    expect(JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).scripts["admin:promote"]).toBe("node scripts/admin/promote.mjs");
  });
});
