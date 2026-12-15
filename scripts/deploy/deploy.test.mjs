import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { configForStorage, keepR2Binding, parseArgs, withoutMissingBuckets } from "./deploy.mjs";

const read = (p) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const pkg = JSON.parse(read("package.json"));
const listing = (names) => ({ status: 0, stdout: names.map((n) => `name:           ${n}\ncreation_date:  2026-12-15\n`).join("\n") });

describe("parseArgs", () => {
  it("defaults to D1 and passes other flags through to wrangler", () => {
    expect(parseArgs([])).toEqual({ storage: "d1", wranglerArgs: [] });
    expect(parseArgs(["--", "--dry-run"])).toEqual({ storage: "d1", wranglerArgs: ["--dry-run"] });
  });
  it("reads --storage in both spellings and removes it from the wrangler arguments", () => {
    expect(parseArgs(["--storage", "r2", "--dry-run"])).toEqual({ storage: "r2", wranglerArgs: ["--dry-run"] });
    expect(parseArgs(["--storage=r2"])).toEqual({ storage: "r2", wranglerArgs: [] });
    expect(parseArgs(["--storage", "d1"]).storage).toBe("d1");
  });
  it("rejects an unknown or missing storage value instead of deploying with a typo", () => {
    expect(() => parseArgs(["--storage", "s3"])).toThrow(/must be one of: d1, r2/);
    expect(() => parseArgs(["--storage"])).toThrow(/must be one of/);
    expect(() => parseArgs(["--storage="])).toThrow(/must be one of/);
  });
});

describe("keepR2Binding", () => {
  it("keeps the binding only when the bucket is listed", () => {
    expect(keepR2Binding(listing(["superboard-attachments"]), "superboard-attachments")).toBe(true);
    expect(keepR2Binding(listing(["other"]), "superboard-attachments")).toBe(false);
    expect(keepR2Binding(listing([]), "superboard-attachments")).toBe(false);
  });
  it("drops it when R2 is not enabled on the account (the list command fails)", () => {
    expect(keepR2Binding({ status: 1, stdout: "Please enable R2 through the Cloudflare Dashboard. [code: 10042]" }, "superboard-attachments")).toBe(false);
  });
  it("does not match a bucket whose name merely contains ours", () => {
    expect(keepR2Binding(listing(["superboard-attachments-old"]), "superboard-attachments")).toBe(false);
    expect(keepR2Binding(listing(["my-superboard-attachments"]), "superboard-attachments")).toBe(false);
  });
});

describe("configForStorage", () => {
  const config = {
    name: "superboard",
    vars: { ATTACHMENT_STORAGE: "d1", OTHER: "keep" },
    r2_buckets: [{ binding: "ATTACHMENTS", bucket_name: "superboard-attachments" }],
    d1_databases: [{ binding: "DB" }],
  };
  it("d1: sets the variable and leaves R2 out entirely, whether or not the bucket exists", () => {
    for (const existing of [[], ["superboard-attachments"]]) {
      const out = configForStorage(config, "d1", existing);
      expect(out.vars).toEqual({ ATTACHMENT_STORAGE: "d1", OTHER: "keep" });
      expect(out.r2_buckets).toEqual([]);
    }
  });
  it("r2: sets the variable and keeps the binding when the bucket exists", () => {
    const out = configForStorage(config, "r2", ["superboard-attachments"]);
    expect(out.vars).toEqual({ ATTACHMENT_STORAGE: "r2", OTHER: "keep" });
    expect(out.r2_buckets).toEqual(config.r2_buckets);
  });
  it("r2 without a bucket fails with instructions rather than deploying a Worker that can only answer 503", () => {
    expect(() => configForStorage(config, "r2", [])).toThrow(/payment method.*wrangler r2 bucket create/s);
  });
  it("leaves the rest of the config alone and does not mutate its input", () => {
    const copy = JSON.parse(JSON.stringify(config));
    const out = configForStorage(config, "d1", []);
    expect(out.d1_databases).toEqual(config.d1_databases);
    expect(out.name).toBe("superboard");
    expect(config).toEqual(copy);
    expect(configForStorage({ name: "a" }, "d1", []).vars).toEqual({ ATTACHMENT_STORAGE: "d1" });
  });
});

describe("withoutMissingBuckets", () => {
  it("keeps only the bindings whose buckets exist and tolerates no R2 at all", () => {
    const config = { r2_buckets: [{ binding: "A", bucket_name: "a" }, { binding: "X", bucket_name: "x" }] };
    expect(withoutMissingBuckets(config, ["x"]).r2_buckets).toEqual([{ binding: "X", bucket_name: "x" }]);
    expect(withoutMissingBuckets({ name: "a" }, []).r2_buckets).toEqual([]);
  });
});

describe("wiring", () => {
  it("`pnpm run deploy` goes through the script", () => {
    expect(pkg.scripts.deploy).toBe("node scripts/deploy/deploy.mjs");
  });
  it("wrangler.jsonc defaults to D1 storage, keeps the R2 binding for local dev, and carries the real database id", () => {
    const wrangler = JSON.parse(read("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
    expect(wrangler.vars).toEqual({ ATTACHMENT_STORAGE: "d1" });
    expect(wrangler.r2_buckets).toEqual([{ binding: "ATTACHMENTS", bucket_name: "superboard-attachments" }]);
    expect(wrangler.d1_databases[0].database_id).not.toMatch(/REPLACE/);
  });
});
