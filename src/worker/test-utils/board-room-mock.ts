import type { DurableObjectNamespace } from "@cloudflare/workers-types";
import type { RealtimeEvent } from "@shared/realtime";

export interface TestBoardRooms {
  namespace: DurableObjectNamespace;
  /** Every broadcast the Worker sent, in order, with the room (board id) it went to. */
  published: Array<{ boardId: string; event: RealtimeEvent }>;
  /** Every WebSocket upgrade forwarded to a room, with the headers the room would trust. */
  upgrades: Array<{ boardId: string; user: string | null }>;
  /** When true, broadcasts reject (to prove realtime failures never fail a write). */
  failPublish: boolean;
}

/** Stand-in for the BOARD_ROOM Durable Object namespace. */
export function createTestBoardRooms(): TestBoardRooms {
  const state: TestBoardRooms = {
    published: [],
    upgrades: [],
    failPublish: false,
    namespace: undefined as unknown as DurableObjectNamespace,
  };

  state.namespace = {
    idFromName: (name: string) => ({ name, toString: () => name }),
    get: (id: { name: string }) => ({
      fetch: async (input: string | Request, init?: RequestInit) => {
        const req = typeof input === "string" ? new Request(input, init) : input;
        if (req.headers.get("Upgrade")?.toLowerCase() === "websocket") {
          state.upgrades.push({ boardId: id.name, user: req.headers.get("X-Gravity-User") });
          return new Response("upgraded", { status: 200 });
        }
        if (state.failPublish) throw new Error("room unavailable");
        state.published.push({ boardId: id.name, event: JSON.parse(await req.text()) as RealtimeEvent });
        return new Response(null, { status: 204 });
      },
    }),
  } as unknown as DurableObjectNamespace;

  return state;
}
