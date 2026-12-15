import type { QueryKey } from "@tanstack/react-query";
import { parseRealtimeMessage, type RealtimeEvent } from "@shared/realtime";

type InvalidateEvent = Extract<RealtimeEvent, { type: "invalidate" }>;

/** Which TanStack Query caches a server event makes stale. */
export function scopeToQueryKeys(
  event: InvalidateEvent,
  ctx: { boardId: string; workspaceId: string | null }
): QueryKey[] {
  switch (event.scope) {
    case "tasks":
      return [["tasks", ctx.boardId], ["my-tasks"]];
    case "lists":
      return [["lists", ctx.boardId]];
    case "labels":
      return [["labels", ctx.boardId]];
    case "comments":
      return event.taskId ? [["comments", event.taskId]] : [];
    case "attachments":
      return event.taskId ? [["attachments", event.taskId]] : [];
    case "boards":
      return ctx.workspaceId ? [["boards", ctx.workspaceId]] : [];
  }
}

/** Exponential backoff with jitter: ~1s, 2s, 4s ... capped at 30s. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.5 + random() / 2));
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * Collects invalidations for a short window and flushes them once, deferring while the user has
 * mutations in flight so a remote refetch can never overwrite their optimistic update.
 */
export function createInvalidationBatcher(opts: {
  flush: (keys: QueryKey[]) => void;
  isBusy: () => boolean;
  delayMs?: number;
  maxDeferrals?: number;
  setTimer?: (fn: () => void, ms: number) => Timer;
  clearTimer?: (t: Timer) => void;
}) {
  const delay = opts.delayMs ?? 150;
  const maxDeferrals = opts.maxDeferrals ?? 20;
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t));
  const pending = new Map<string, QueryKey>();
  let timer: Timer | null = null;
  let deferrals = 0;

  function run() {
    timer = null;
    if (opts.isBusy() && deferrals < maxDeferrals) {
      deferrals++;
      timer = setTimer(run, delay);
      return;
    }
    deferrals = 0;
    const keys = [...pending.values()];
    pending.clear();
    if (keys.length > 0) opts.flush(keys);
  }

  return {
    add(keys: readonly QueryKey[]) {
      for (const k of keys) pending.set(JSON.stringify(k), k);
      if (pending.size > 0 && timer === null) timer = setTimer(run, delay);
    },
    dispose() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      pending.clear();
    },
  };
}

export type ConnectionStatus = "connecting" | "open" | "reconnecting" | "closed";

export type SocketLike = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
};

/** Close codes after which retrying cannot succeed (policy violation, or removed from the workspace). */
const PERMANENT_CLOSE_CODES = new Set([1008, 4403]);

export function createRealtimeConnection(opts: {
  url: string;
  createSocket: (url: string) => SocketLike;
  onEvent: (event: RealtimeEvent) => void;
  /** `isReconnect` is true after a drop: refetch everything, because events may have been missed. */
  onOpen?: (isReconnect: boolean) => void;
  onStatus?: (status: ConnectionStatus) => void;
  setTimer?: (fn: () => void, ms: number) => Timer;
  clearTimer?: (t: Timer) => void;
  random?: () => number;
  heartbeatMs?: number;
  /** Consecutive failed attempts (never reaching "open") before giving up. */
  maxFailures?: number;
}) {
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t));
  const heartbeatMs = opts.heartbeatMs ?? 25_000;
  const maxFailures = opts.maxFailures ?? 12;

  let socket: SocketLike | null = null;
  let retryTimer: Timer | null = null;
  let heartbeat: Timer | null = null;
  let failures = 0;
  let hasOpened = false;
  let disposed = false;

  function stopHeartbeat() {
    if (heartbeat !== null) clearTimer(heartbeat);
    heartbeat = null;
  }

  function scheduleHeartbeat() {
    stopHeartbeat();
    heartbeat = setTimer(() => {
      try {
        socket?.send("ping");
      } catch {
        /* the close handler will deal with it */
      }
      if (!disposed) scheduleHeartbeat();
    }, heartbeatMs);
  }

  function connect() {
    if (disposed) return;
    opts.onStatus?.(hasOpened ? "reconnecting" : "connecting");
    const ws = opts.createSocket(opts.url);
    socket = ws;

    ws.onopen = () => {
      if (disposed || socket !== ws) return;
      const isReconnect = hasOpened;
      hasOpened = true;
      failures = 0;
      opts.onStatus?.("open");
      scheduleHeartbeat();
      opts.onOpen?.(isReconnect);
    };

    ws.onmessage = (ev) => {
      if (disposed || socket !== ws) return; // a closed/replaced socket must never deliver late events
      const event = parseRealtimeMessage(ev.data);
      if (!event) return;
      if (event.type === "kick") {
        // Removed from the workspace: stop for good, without waiting for the close handshake.
        disposed = true;
        stopHeartbeat();
        socket = null;
        try {
          ws.close(1000, "removed");
        } catch {
          /* ignore */
        }
        opts.onStatus?.("closed");
      }
      opts.onEvent(event);
    };

    ws.onerror = () => {
      // `onclose` always follows; handle everything there.
    };

    ws.onclose = (ev) => {
      stopHeartbeat();
      if (disposed || socket !== ws) return;
      socket = null;
      if (PERMANENT_CLOSE_CODES.has(ev.code)) {
        opts.onStatus?.("closed");
        return;
      }
      failures++;
      if (failures > maxFailures) {
        opts.onStatus?.("closed");
        return;
      }
      opts.onStatus?.("reconnecting");
      retryTimer = setTimer(connect, backoffDelay(failures - 1, opts.random));
    };
  }

  return {
    connect,
    close() {
      disposed = true;
      stopHeartbeat();
      if (retryTimer !== null) clearTimer(retryTimer);
      retryTimer = null;
      const ws = socket;
      socket = null;
      try {
        ws?.close(1000, "client closing");
      } catch {
        /* ignore */
      }
      opts.onStatus?.("closed");
    },
  };
}
