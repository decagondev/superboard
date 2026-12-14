import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/worker/db/schema/index.ts",
  out: "./drizzle/migrations",
  dialect: "sqlite",
});
