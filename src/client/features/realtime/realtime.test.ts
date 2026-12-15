import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backoffDelay,
  createInvalidationBatcher,
  createRealtimeConnection,
  scopeToQueryKeys,
  type ConnectionStatus,
  type SocketLike,
} from "./realtime";

const ctx = { boardId: "b1", workspaceId: "w1" };
const inv = (scope: Parameters<typeof scopeToQueryKeys>[0]["scope"], extra: object = {}) =>
  ({ v: 1, type: "invalidate", scope, ...extra }) as Parameters<typeof scopeToQueryKeys>[0];

describe("scopeToQueryKeys (S23 unit)", () => {
  it("maps every scope to the caches it makes stale", () => {
    expect(scopeToQueryKeys(inv("tasks"), ctx)).toEqual([["tasks", "b1"], ["my-tasks"]]);
    expect(scopeToQueryKeys(inv("lists"), ctx)).toEqual([["lists", "b1"]]);
    expect(scopeToQueryKeys(inv("labels"), ctx)).toEqual([["labels", "b1"]]);
    expect(scopeToQueryKeys(inv("comments", { taskId: "t9" }), ctx)).toEqual([["comments", "t9"]]);
    expect(scopeToQueryKeys(inv("attachments", { taskId: "t9" }), ctx)).toEqual([["attachments", "t9"]]);
    expect(scopeToQueryKeys(inv("boards"), ctx)).toEqual([["boards", "w1"]]);
  });

  it("ignores events that lack the id they need", () => {
    expect(scopeToQueryKeys(inv("comments"), ctx)).toEqual([]);
    expect(scopeToQueryKeys(inv("attachments"), ctx)).toEqual([]);
    expect(scopeToQueryKeys(inv("boards"), { boardId: "b1", workspaceId: null })).toEqual([]);
  });
});

describe("backoffDelay (S23 unit)", () => {
  it("grows exponentially with jitter and caps at 30s", () => {
    expect(backoffDelay(0, () => 1)).toBe(1000);
    expect(backoffDelay(0, () => 0)).toBe(500);
    expect(backoffDelay(3, () => 1)).toBe(8000);
    expect(backoffDelay(10, () => 1)).toBe(30_000);
    expect(backoffDelay(100, () => 1)).toBe(30_000);
    expect(backoffDelay(-5, () => 1)).toBe(1000);
  });
});

describe("invalidation batcher (S23 unit)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("coalesces a burst of events into one flush with de-duplicated keys", () => {
    const flush = vi.fn();
    const b = createInvalidationBatcher({ flush, isBusy: () => false });
    b.add([["tasks", "b1"], ["my-tasks"]]);
    b.add([["tasks", "b1"]]);
    b.add([["lists", "b1"]]);
    expect(flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush.mock.calls[0][0]).toEqual([["tasks", "b1"], ["my-tasks"], ["lists", "b1"]]);
    vi.advanceTimersByTime(1000);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("defers while the user has mutations in flight so optimistic updates are not overwritten", () => {
    const flush = vi.fn();
    let busy = true;
    const b = createInvalidationBatcher({ flush, isBusy: () => busy });
    b.add([["tasks", "b1"]]);
    vi.advanceTimersByTime(150 * 3);
    expect(flush).not.toHaveBeenCalled();
    busy = false;
    vi.advanceTimersByTime(150);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("never defers forever", () => {
    const flush = vi.fn();
    const b = createInvalidationBatcher({ flush, isBusy: () => true, maxDeferrals: 3 });
    b.add([["tasks", "b1"]]);
    vi.advanceTimersByTime(150 * 10);
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("dispose cancels pending work", () => {
    const flush = vi.fn();
    const b = createInvalidationBatcher({ flush, isBusy: () => false });
    b.add([["tasks", "b1"]]);
    b.dispose();
    vi.advanceTimersByTime(1000);
    expect(flush).not.toHaveBeenCalled();
  });
});

class FakeSocket implements SocketLike {
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  sent: string[] = [];
  closed: Array<{ code?: number; reason?: string }> = [];
  send(d: string) {
    this.sent.push(d);
  }
  close(code?: number, reason?: string) {
    this.closed.push({ code, reason });
  }
  open() {
    this.onopen?.({});
  }
  message(data: unknown) {
    this.onmessage?.({ data });
  }
  drop(code = 1006) {
    this.onclose?.({ code });
  }
}

describe("realtime connection (S23 unit)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(extra: Partial<Parameters<typeof createRealtimeConnection>[0]> = {}) {
    const sockets: FakeSocket[] = [];
    const statuses: ConnectionStatus[] = [];
    const events: unknown[] = [];
    const opens: boolean[] = [];
    const conn = createRealtimeConnection({
      url: "ws://x/api/boards/b1/ws",
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      onEvent: (e) => events.push(e),
      onOpen: (r) => opens.push(r),
      onStatus: (s) => statuses.push(s),
      random: () => 1,
      ...extra,
    });
    return { conn, sockets, statuses, events, opens };
  }

  it("connects, forwards valid events, and ignores pongs and garbage", () => {
    const { conn, sockets, statuses, events, opens } = setup();
    conn.connect();
    expect(statuses).toEqual(["connecting"]);
    sockets[0].open();
    expect(statuses.at(-1)).toBe("open");
    expect(opens).toEqual([false]);
    sockets[0].message(JSON.stringify({ v: 1, type: "invalidate", scope: "tasks" }));
    sockets[0].message("pong");
    sockets[0].message("{bad json");
    sockets[0].message(JSON.stringify({ v: 1, type: "evil" }));
    expect(events).toHaveLength(1);
  });

  it("reconnects with backoff after a drop and flags the reconnect so callers resync", () => {
    const { conn, sockets, statuses, opens } = setup();
    conn.connect();
    sockets[0].open();
    sockets[0].drop(1006);
    expect(statuses.at(-1)).toBe("reconnecting");
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    sockets[1].open();
    expect(opens).toEqual([false, true]);
    expect(statuses.at(-1)).toBe("open");
  });

  it("backs off further on repeated failures and resets after a successful open", () => {
    const { conn, sockets } = setup();
    conn.connect();
    sockets[0].drop(); // failure 1 -> 1s
    vi.advanceTimersByTime(1000);
    sockets[1].drop(); // failure 2 -> 2s
    vi.advanceTimersByTime(1999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    sockets[2].open(); // success resets
    sockets[2].drop();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(4);
  });

  it("does not retry after being kicked or after a policy close", () => {
    for (const code of [4403, 1008]) {
      const { conn, sockets, statuses } = setup();
      conn.connect();
      sockets[0].open();
      sockets[0].drop(code);
      expect(statuses.at(-1)).toBe("closed");
      vi.advanceTimersByTime(120_000);
      expect(sockets).toHaveLength(1);
    }
  });

  it("gives up after too many consecutive failures", () => {
    const { conn, sockets, statuses } = setup({ maxFailures: 3 });
    conn.connect();
    for (let i = 0; i < 6; i++) {
      sockets.at(-1)!.drop();
      vi.advanceTimersByTime(60_000);
    }
    expect(statuses.at(-1)).toBe("closed");
    expect(sockets.length).toBe(4); // initial + 3 retries
  });

  it("a kick message stops the client for good without waiting for the close handshake", () => {
    const { conn, sockets, statuses, events } = setup({ heartbeatMs: 1000 });
    conn.connect();
    sockets[0].open();
    sockets[0].message(JSON.stringify({ v: 1, type: "kick", userId: "me" }));
    expect(statuses.at(-1)).toBe("closed");
    expect(events).toEqual([{ v: 1, type: "kick", userId: "me" }]);
    expect(sockets[0].closed).toEqual([{ code: 1000, reason: "removed" }]);

    // the transport may never report a close; even if it does, or time passes, nothing reconnects or pings
    vi.advanceTimersByTime(120_000);
    sockets[0].drop(1006);
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
    expect(sockets[0].sent).toEqual([]);

    // and later messages are ignored
    sockets[0].message(JSON.stringify({ v: 1, type: "invalidate", scope: "tasks" }));
    expect(events).toHaveLength(1);
  });

  it("sends keep-alive pings while open and stops them on close()", () => {
    const { conn, sockets } = setup({ heartbeatMs: 1000 });
    conn.connect();
    sockets[0].open();
    vi.advanceTimersByTime(3000);
    expect(sockets[0].sent).toEqual(["ping", "ping", "ping"]);
    conn.close();
    vi.advanceTimersByTime(5000);
    expect(sockets[0].sent).toHaveLength(3);
    expect(sockets[0].closed).toEqual([{ code: 1000, reason: "client closing" }]);
  });

  it("close() cancels a pending reconnect and ignores late socket events", () => {
    const { conn, sockets, events } = setup();
    conn.connect();
    sockets[0].open();
    sockets[0].drop();
    conn.close();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
    sockets[0].open();
    sockets[0].message(JSON.stringify({ v: 1, type: "invalidate", scope: "tasks" }));
    sockets[0].drop();
    expect(sockets).toHaveLength(1);
    expect(events).toHaveLength(0); // nothing is delivered after close()
  });
});
