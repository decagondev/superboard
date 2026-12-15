/**
 * Real-time protocol between the BoardRoom Durable Object and browsers (S23).
 * Events carry no business data, only "something changed here": clients refetch through the
 * normal, permission-checked API, so the socket can never leak more than scope names and ids.
 */

export const REALTIME_SCOPES = ["tasks", "lists", "labels", "comments", "attachments", "boards"] as const;
export type RealtimeScope = (typeof REALTIME_SCOPES)[number];

export type RealtimeEvent =
  | {
      v: 1;
      type: "invalidate";
      scope: RealtimeScope;
      /** Present for `comments` and `attachments`. */
      taskId?: string;
      /** Present for `boards`. */
      workspaceId?: string;
      /** User who made the change. */
      by?: string;
    }
  | { v: 1; type: "presence"; count: number }
  | { v: 1; type: "kick"; userId: string };

const isScope = (v: unknown): v is RealtimeScope =>
  typeof v === "string" && (REALTIME_SCOPES as readonly string[]).includes(v);
const optString = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 128 ? v : undefined);

/** Validates an untrusted wire message. Returns null for anything that is not a known event. */
export function parseRealtimeMessage(raw: unknown): RealtimeEvent | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > 4096) return null;
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const m = data as Record<string, unknown>;
  if (m.v !== 1) return null;

  if (m.type === "invalidate" && isScope(m.scope)) {
    return {
      v: 1,
      type: "invalidate",
      scope: m.scope,
      taskId: optString(m.taskId),
      workspaceId: optString(m.workspaceId),
      by: optString(m.by),
    };
  }
  if (m.type === "presence" && typeof m.count === "number" && Number.isInteger(m.count) && m.count >= 0 && m.count < 100_000) {
    return { v: 1, type: "presence", count: m.count };
  }
  if (m.type === "kick" && optString(m.userId)) {
    return { v: 1, type: "kick", userId: m.userId as string };
  }
  return null;
}

export function invalidateEvent(
  scope: RealtimeScope,
  extra: { taskId?: string; workspaceId?: string; by?: string } = {}
): RealtimeEvent {
  return { v: 1, type: "invalidate", scope, ...extra };
}
