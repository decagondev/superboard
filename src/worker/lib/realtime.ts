import type { Context } from "hono";
import { invalidateEvent, type RealtimeEvent, type RealtimeScope } from "@shared/realtime";
import type { AppEnv } from "../types";

/** Sends events to a board's room. Never throws: realtime is best-effort and must not fail a write. */
export async function publishEvents(c: Context<AppEnv>, boardId: string, events: RealtimeEvent[]): Promise<void> {
  const ns = c.env.BOARD_ROOM;
  if (!ns || events.length === 0) return;

  const send = (async () => {
    try {
      const stub = ns.get(ns.idFromName(boardId));
      for (const event of events) {
        await stub.fetch("https://board-room.internal/broadcast", {
          method: "POST",
          body: JSON.stringify(event),
        });
      }
    } catch (err) {
      console.error("Realtime publish failed", { boardId, err });
    }
  })();

  try {
    c.executionCtx.waitUntil(send); // production: respond immediately, deliver in the background
  } catch {
    await send; // no execution context (tests / local scripts)
  }
}

/** Convenience for the common case: one or more invalidation scopes, attributed to the caller. */
export function publishChange(
  c: Context<AppEnv>,
  boardId: string,
  scopes: RealtimeScope | RealtimeScope[],
  extra: { taskId?: string; workspaceId?: string } = {}
): Promise<void> {
  const by = c.get("userId") ?? undefined;
  return publishEvents(
    c,
    boardId,
    (Array.isArray(scopes) ? scopes : [scopes]).map((scope) => invalidateEvent(scope, { ...extra, by }))
  );
}
