import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { keepR2Binding, withoutMissingBuckets } from "./deploy.mjs";

const pkg = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8"));
const listing = (names) => ({ status: 0, stdout: names.map((n) => `name:           ${n}\ncreation_date:  2026-12-15\n`).join("\n") });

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

describe("withoutMissingBuckets", () => {
  const config = { name: "superboard", r2_buckets: [{ binding: "ATTACHMENTS", bucket_name: "superboard-attachments" }, { binding: "X", bucket_name: "x" }], d1_databases: [{ binding: "DB" }] };
  it("removes only bindings whose buckets are missing and leaves the rest of the config alone", () => {
    const out = withoutMissingBuckets(config, ["x"]);
    expect(out.r2_buckets).toEqual([{ binding: "X", bucket_name: "x" }]);
    expect(out.d1_databases).toEqual(config.d1_databases);
    expect(out.name).toBe("superboard");
    expect(withoutMissingBuckets(config, []).r2_buckets).toEqual([]);
  });
  it("does not mutate its input and tolerates a config with no R2", () => {
    const copy = JSON.parse(JSON.stringify(config));
    withoutMissingBuckets(config, []);
    expect(config).toEqual(copy);
    expect(withoutMissingBuckets({ name: "a" }, []).r2_buckets).toEqual([]);
  });
});

describe("wiring", () => {
  it("`pnpm run deploy` goes through the script (and the app's R2 binding stays in wrangler.jsonc for local dev)", () => {
    expect(pkg.scripts.deploy).toBe("node scripts/deploy/deploy.mjs");
    const wrangler = readFileSync(resolve(__dirname, "../../wrangler.jsonc"), "utf8");
    expect(wrangler).toMatch(/"r2_buckets"/);
    expect(wrangler).not.toContain("REPLACE_WITH_YOUR_D1_DATABASE_ID");
  });
});
