# ADR-0004: Real-Time Sync with Durable Objects and Invalidation Events

- **Status:** Accepted
- **Date:** 2026-12-14 (recorded retroactively in S33; the decision was made and built in S23)

## Context
Two people on one board should see each other's changes without refreshing. D1 has no subscriptions. We also want the permission model to stay in one place: the existing, tested API.

## Decision
- One **Durable Object per board** (`BoardRoom`, `idFromName(boardId)`) holds that board's WebSockets via the Hibernation API.
- The WebSocket carries **invalidation hints, not data**: `{ type: "invalidate", scope, taskId? }`. On receiving one, the client invalidates the matching TanStack Query keys and refetches through the normal API.
- The upgrade route authenticates the session, checks workspace membership and checks the `Origin` header before handing the socket to the room.
- Publishing is best-effort after the database write and can never fail or lose a write.

## Alternatives considered
- **Push full objects over the socket.** Faster, but duplicates permission logic and can leak content if a room is ever mis-scoped; also needs conflict handling.
- **Polling.** Simple, but wasteful and slow to feel live.
- **Third-party realtime service.** Another vendor and credential for a feature the platform already offers.

## Consequences
- **Positive:** correctness never depends on delivery (a dropped event costs one refetch later); the socket cannot leak more than ids; idle boards cost nothing; the whole thing is testable with fakes plus a real-runtime smoke script.
- **Negative:** each event causes a refetch, including for the person who made the change (no echo suppression, deliberately); presence counts sockets, so two tabs count twice; a server-initiated close was not observed by Node clients under local `wrangler dev`, so removed members get an explicit `kick` message first (BUG-009). Behaviour on a real deployment is unverified.
