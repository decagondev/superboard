import { describe, it, expect } from "vitest";
import { hc } from "hono/client";
import app, { type AppType } from "../../worker";
import { createTestD1 } from "../../worker/test-utils/d1-mock";
import type { Bindings } from "../../worker/types";

describe("Hono RPC client smoke test (S01)", () => {
  it("calls /api/health via typed hc<AppType> with custom fetch routed to Hono app", async () => {
    const db = createTestD1();
    try {
      const env: Bindings = {
        DB: db,
        BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
        BETTER_AUTH_URL: "http://localhost:5173",
      };
      const client = hc<AppType>("http://localhost", {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          app.request(input.toString(), init, env),
      });

      const res = await client.api.health.$get();
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe("ok");
      if (body.status === "ok") {
        expect(body.db).toBe("connected");
      }
    } finally {
      db.close();
    }
  });
});
