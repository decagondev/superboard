import type { DurableObjectState } from "@cloudflare/workers-types";
import { parseRealtimeMessage, type RealtimeEvent } from "@shared/realtime";

type Socket = {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment?(value: unknown): void;
  deserializeAttachment?(): unknown;
};

/** Delivers `message` to every socket; a dead socket never blocks the others. */
export function deliver(sockets: readonly Socket[], message: string): number {
  let delivered = 0;
  for (const ws of sockets) {
    try {
      ws.send(message);
      delivered++;
    } catch {
      /* the runtime cleans up closed sockets; ignore */
    }
  }
  return delivered;
}

/**
 * One instance per board (addressed by `idFromName(boardId)` from the authenticated Worker route,
 * so browsers can never reach a room directly). Uses the WebSocket Hibernation API: the object is
 * evicted from memory while sockets stay connected, so idle boards cost nothing.
 *
 * Intentionally a plain class (no `extends DurableObject` from "cloudflare:workers") so the Worker
 * entry stays importable in Node-based tests.
 */
export class BoardRoom {
  constructor(private readonly state: DurableObjectState) {
    // Keep-alive without waking the object: the runtime answers "ping" itself.
    const Pair = (globalThis as { WebSocketRequestResponsePair?: new (req: string, res: string) => unknown })
      .WebSocketRequestResponsePair;
    if (Pair) {
      (state as unknown as { setWebSocketAutoResponse(p: unknown): void }).setWebSocketAutoResponse(
        new Pair("ping", "pong")
      );
    }
  }

  private sockets(): Socket[] {
    return this.state.getWebSockets() as unknown as Socket[];
  }

  private presence(): string {
    const event: RealtimeEvent = { v: 1, type: "presence", count: this.sockets().length };
    return JSON.stringify(event);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Internal: the Worker publishes an event after a successful mutation.
    if (request.method === "POST" && url.pathname === "/broadcast") {
      const body = await request.text();
      const event = parseRealtimeMessage(body);
      if (!event) return new Response("Bad event", { status: 400 });

      if (event.type === "kick") {
        const kicked = new Set<Socket>();
        for (const ws of this.sockets()) {
          const attached = ws.deserializeAttachment?.() as { userId?: string } | null;
          if (attached?.userId !== event.userId) continue;
          kicked.add(ws);
          // Tell the client explicitly first: it must stop for good even if the close handshake
          // is slow or never completes on the transport (it differs between runtimes and clients).
          deliver([ws], JSON.stringify(event));
          try {
            ws.close(4403, "Removed from workspace");
          } catch {
            /* already closed */
          }
        }
        // Report presence from who is left, not from the runtime's list (a closing socket may still be in it).
        const remaining = this.sockets().filter((s) => !kicked.has(s));
        const presence: RealtimeEvent = { v: 1, type: "presence", count: remaining.length };
        deliver(remaining, JSON.stringify(presence));
        return new Response(null, { status: 204 });
      }
      const delivered = deliver(this.sockets(), JSON.stringify(event));
      return new Response(JSON.stringify({ delivered }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // Browser connection (already authenticated and authorised by the Worker route).
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const Pair = (globalThis as { WebSocketPair?: new () => Record<number, unknown> }).WebSocketPair;
      if (!Pair) return new Response("WebSockets are not supported here", { status: 501 });
      const pair = new Pair();
      const client = pair[0];
      const server = pair[1] as Socket;
      const userId = request.headers.get("X-Gravity-User") ?? "";
      this.state.acceptWebSocket(server as never);
      server.serializeAttachment?.({ userId });
      deliver(this.sockets(), this.presence());
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }

    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }

  // Clients only send keep-alives; anything else is ignored (the socket is receive-mostly).
  webSocketMessage(_ws: unknown, _message: string | ArrayBuffer): void {}

  webSocketClose(ws: Socket, code: number): void {
    try {
      ws.close(code >= 1000 && code < 5000 && code !== 1005 && code !== 1006 ? code : 1000, "closing");
    } catch {
      /* already closed */
    }
    // The closing socket may still be listed; exclude it from the count.
    const remaining = this.sockets().filter((s) => s !== ws);
    deliver(remaining, JSON.stringify({ v: 1, type: "presence", count: remaining.length } satisfies RealtimeEvent));
  }

  webSocketError(ws: Socket): void {
    this.webSocketClose(ws, 1011);
  }
}
