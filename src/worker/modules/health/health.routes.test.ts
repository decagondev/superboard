import { describe, it, expect } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import app from "../../index";
import { createFailingD1, createTestD1 } from "../../test-utils/d1-mock";
import type { Bindings } from "../../types";

function makeEnv(db: D1Database = createTestD1()): Bindings {
  return {
    DB: db,
    BETTER_AUTH_SECRET: "test-secret-012345678901234567890123",
    BETTER_AUTH_URL: "http://localhost:5173",
  };
}

describe("GET /api/health (S01 Walking Skeleton & D1 Health Check)", () => {
  it("returns ok and connected when D1 responds to SELECT 1", async () => {
    const db = createTestD1();
    try {
      const res = await app.request("/api/health", { method: "GET" }, makeEnv(db));
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        status: string;
        db: string;
        timestamp: string;
      };
      expect(json.status).toBe("ok");
      expect(json.db).toBe("connected");
      expect(Number.isNaN(Date.parse(json.timestamp))).toBe(false);
    } finally {
      db.close();
    }
  });

  it("returns 500 and disconnected when D1 fails", async () => {
    const res = await app.request(
      "/api/health",
      { method: "GET" },
      makeEnv(createFailingD1("D1 binding offline"))
    );
    expect(res.status).toBe(500);
    const json = (await res.json()) as {
      status: string;
      db: string;
      message: string;
    };
    expect(json.status).toBe("error");
    expect(json.db).toBe("disconnected");
    expect(json.message).toContain("D1 binding offline");
  });

  it("uses per-request D1 bindings without leaking global state (RISK-01 regression)", async () => {
    const healthyDb = createTestD1();
    try {
      const okRes = await app.request("/api/health", {}, makeEnv(healthyDb));
      expect(okRes.status).toBe(200);

      const failRes = await app.request(
        "/api/health",
        {},
        makeEnv(createFailingD1("Isolated failure"))
      );
      expect(failRes.status).toBe(500);

      const okAgainRes = await app.request("/api/health", {}, makeEnv(healthyDb));
      expect(okAgainRes.status).toBe(200);
    } finally {
      healthyDb.close();
    }
  });
});
