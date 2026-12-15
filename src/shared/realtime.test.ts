import { describe, expect, it } from "vitest";
import { REALTIME_SCOPES, invalidateEvent, parseRealtimeMessage } from "./realtime";

describe("realtime protocol (S23 unit)", () => {
  it("parses valid invalidation, presence and kick messages from strings or objects", () => {
    expect(parseRealtimeMessage(JSON.stringify({ v: 1, type: "invalidate", scope: "tasks", by: "u1" }))).toEqual({
      v: 1,
      type: "invalidate",
      scope: "tasks",
      taskId: undefined,
      workspaceId: undefined,
      by: "u1",
    });
    expect(parseRealtimeMessage({ v: 1, type: "invalidate", scope: "comments", taskId: "t1" })).toMatchObject({ scope: "comments", taskId: "t1" });
    expect(parseRealtimeMessage({ v: 1, type: "presence", count: 3 })).toEqual({ v: 1, type: "presence", count: 3 });
    expect(parseRealtimeMessage({ v: 1, type: "kick", userId: "u9" })).toEqual({ v: 1, type: "kick", userId: "u9" });
  });

  it("accepts every declared scope", () => {
    for (const scope of REALTIME_SCOPES) {
      expect(parseRealtimeMessage({ v: 1, type: "invalidate", scope })).toMatchObject({ scope });
    }
  });

  it("rejects anything untrusted or malformed", () => {
    const bad: unknown[] = [
      null,
      undefined,
      42,
      "pong",
      "not json",
      "{",
      [],
      {},
      { v: 2, type: "invalidate", scope: "tasks" },
      { v: 1, type: "invalidate", scope: "users" },
      { v: 1, type: "invalidate" },
      { v: 1, type: "presence", count: -1 },
      { v: 1, type: "presence", count: 1.5 },
      { v: 1, type: "presence", count: "3" },
      { v: 1, type: "presence", count: 1e9 },
      { v: 1, type: "kick" },
      { v: 1, type: "kick", userId: "" },
      { v: 1, type: "unknown" },
      "x".repeat(5000),
    ];
    for (const m of bad) expect(parseRealtimeMessage(m), JSON.stringify(m)?.slice(0, 40)).toBeNull();
  });

  it("drops oversized or non-string optional fields instead of trusting them", () => {
    const e = parseRealtimeMessage({ v: 1, type: "invalidate", scope: "comments", taskId: "x".repeat(200), by: 7 });
    expect(e).toMatchObject({ scope: "comments", taskId: undefined, by: undefined });
  });

  it("builds invalidation events", () => {
    expect(invalidateEvent("boards", { workspaceId: "w1", by: "u1" })).toEqual({ v: 1, type: "invalidate", scope: "boards", workspaceId: "w1", by: "u1" });
  });
});
