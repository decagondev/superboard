import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardRoom, deliver } from "./board-room";

class FakeWS {
  sent: string[] = [];
  closed: Array<{ code?: number; reason?: string }> = [];
  attachment: unknown = null;
  throwOnSend = false;
  send(m: string) {
    if (this.throwOnSend) throw new Error("socket closed");
    this.sent.push(m);
  }
  close(code?: number, reason?: string) {
    this.closed.push({ code, reason });
  }
  serializeAttachment(v: unknown) {
    this.attachment = v;
  }
  deserializeAttachment() {
    return this.attachment;
  }
  get messages() {
    return this.sent.map((s) => JSON.parse(s));
  }
}

function makeRoom(initial: FakeWS[] = []) {
  const sockets = [...initial];
  const autoResponses: unknown[] = [];
  const state = {
    getWebSockets: () => sockets,
    acceptWebSocket: (ws: FakeWS) => void sockets.push(ws),
    setWebSocketAutoResponse: (p: unknown) => void autoResponses.push(p),
  };
  const room = new BoardRoom(state as never);
  return { room, sockets, autoResponses };
}

const post = (body: unknown) =>
  new Request("https://board-room.internal/broadcast", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

afterEach(() => vi.unstubAllGlobals());

describe("deliver (S23 unit)", () => {
  it("sends to every socket, counts successes and survives a dead one", () => {
    const a = new FakeWS();
    const dead = new FakeWS();
    dead.throwOnSend = true;
    const b = new FakeWS();
    expect(deliver([a, dead, b], "hello")).toBe(2);
    expect(a.sent).toEqual(["hello"]);
    expect(b.sent).toEqual(["hello"]);
    expect(deliver([], "x")).toBe(0);
  });
});

describe("BoardRoom Durable Object (S23)", () => {
  it("fans a broadcast out to every connected socket and reports the delivery count", async () => {
    const a = new FakeWS();
    const b = new FakeWS();
    const { room } = makeRoom([a, b]);
    const res = await room.fetch(post({ v: 1, type: "invalidate", scope: "tasks", by: "u1" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ delivered: 2 });
    for (const ws of [a, b]) expect(ws.messages).toEqual([expect.objectContaining({ type: "invalidate", scope: "tasks", by: "u1" })]);
  });

  it("re-serialises through the validator, so unknown fields never reach clients", async () => {
    const a = new FakeWS();
    const { room } = makeRoom([a]);
    await room.fetch(post({ v: 1, type: "invalidate", scope: "tasks", secret: "do not forward", title: "Private" }));
    expect(a.sent[0]).not.toContain("secret");
    expect(a.sent[0]).not.toContain("Private");
  });

  it("rejects malformed or unknown events without delivering anything", async () => {
    const a = new FakeWS();
    const { room } = makeRoom([a]);
    for (const bad of ["not json", { v: 1, type: "invalidate", scope: "nope" }, { type: "invalidate", scope: "tasks" }, { v: 1, type: "kick" }]) {
      const res = await room.fetch(post(bad));
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect(a.sent).toEqual([]);
  });

  it("a broadcast with nobody connected is a harmless no-op, and one dead socket does not block the rest", async () => {
    const empty = makeRoom();
    expect(await (await empty.room.fetch(post({ v: 1, type: "invalidate", scope: "lists" }))).json()).toEqual({ delivered: 0 });

    const dead = new FakeWS();
    dead.throwOnSend = true;
    const live = new FakeWS();
    const { room } = makeRoom([dead, live]);
    expect(await (await room.fetch(post({ v: 1, type: "invalidate", scope: "lists" }))).json()).toEqual({ delivered: 1 });
    expect(live.sent).toHaveLength(1);
  });

  it("answers 426 to plain HTTP and 501 when WebSockets are unavailable", async () => {
    const { room } = makeRoom();
    expect((await room.fetch(new Request("https://board-room.internal/"))).status).toBe(426);
    const noPair = await room.fetch(new Request("https://board-room.internal/", { headers: { Upgrade: "websocket" } }));
    expect(noPair.status).toBe(501);
  });

  it("accepts an upgrade, remembers the user on the socket and tells everyone the new head-count", async () => {
    const existing = new FakeWS();
    const client = new FakeWS();
    const server = new FakeWS();
    vi.stubGlobal("WebSocketPair", class { 0 = client; 1 = server; });
    // Node's Response refuses status 101; workerd allows it. Capture what the room asks for.
    const RealResponse = Response;
    vi.stubGlobal(
      "Response",
      class extends RealResponse {
        declare webSocket: WebSocket | null;
        constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
          super(null, init?.status === 101 ? { status: 200 } : init);
          if (init?.status === 101) {
            this.webSocket = init.webSocket as WebSocket;
            Object.defineProperty(this, "status", { value: 101 });
          }
          void body;
        }
      }
    );

    const { room, sockets } = makeRoom([existing]);
    const res = (await room.fetch(
      new Request("https://board-room.internal/ws", { headers: { Upgrade: "websocket", "X-Gravity-User": "u42" } })
    )) as Response & { webSocket?: unknown };

    expect(res.status).toBe(101);
    expect(res.webSocket).toBe(client);
    expect(sockets).toContain(server);
    expect(server.attachment).toEqual({ userId: "u42" });
    expect(existing.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 2 });
    expect(server.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 2 });
  });

  it("kick tells the removed user's sockets first, then closes them (code 4403), and updates the others", async () => {
    const kicked1 = new FakeWS();
    kicked1.attachment = { userId: "gone" };
    const kicked2 = new FakeWS();
    kicked2.attachment = { userId: "gone" };
    const stays = new FakeWS();
    stays.attachment = { userId: "stays" };
    const { room } = makeRoom([kicked1, kicked2, stays]);

    const res = await room.fetch(post({ v: 1, type: "kick", userId: "gone" }));
    expect(res.status).toBe(204);
    // an explicit message arrives before the close, so clients stop even if the handshake lingers
    expect(kicked1.messages).toEqual([{ v: 1, type: "kick", userId: "gone" }]);
    expect(kicked2.messages).toEqual([{ v: 1, type: "kick", userId: "gone" }]);
    expect(stays.messages.some((m) => m.type === "kick")).toBe(false); // others never see it
    expect(kicked1.closed).toEqual([{ code: 4403, reason: "Removed from workspace" }]);
    expect(kicked2.closed).toHaveLength(1);
    expect(stays.closed).toEqual([]);
    expect(stays.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 1 }); // only the remaining socket counts
  });

  it("on close, tells the remaining sockets the new count (excluding the closer) and normalises the close code", () => {
    const leaving = new FakeWS();
    const a = new FakeWS();
    const b = new FakeWS();
    const { room } = makeRoom([leaving, a, b]);

    room.webSocketClose(leaving as never, 1006); // 1006 is not sendable; must not throw
    expect(leaving.closed).toEqual([{ code: 1000, reason: "closing" }]);
    expect(a.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 2 });
    expect(b.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 2 });
    expect(leaving.sent).toEqual([]);

    const c = new FakeWS();
    makeRoom([c]).room.webSocketClose(c as never, 4403);
    expect(c.closed[0].code).toBe(4403);
  });

  it("treats a socket error like a close and never throws on an already-closed socket", () => {
    const ws = new FakeWS();
    const other = new FakeWS();
    const { room } = makeRoom([ws, other]);
    ws.close = () => {
      throw new Error("already closed");
    };
    expect(() => room.webSocketError(ws as never)).not.toThrow();
    expect(other.messages.at(-1)).toEqual({ v: 1, type: "presence", count: 1 });
    expect(() => room.webSocketMessage(ws, "ping")).not.toThrow();
  });

  it("registers a ping/pong auto-response so keep-alives never wake the object", () => {
    class Pair {
      constructor(
        public req: string,
        public res: string
      ) {}
    }
    vi.stubGlobal("WebSocketRequestResponsePair", Pair);
    const { autoResponses } = makeRoom();
    expect(autoResponses).toEqual([expect.objectContaining({ req: "ping", res: "pong" })]);
  });
});
