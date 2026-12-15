# System Architecture

## 1. Architectural Style: Modular Vertical Slice Monolith on the Edge

Instead of separating code purely by technical layer (`controllers/`, `services/`, `models/`), **Superboard** organizes both backend and frontend by **domain module** (`boards`, `lists`, `tasks`, `workspaces`, `auth`). Each feature slice owns its validation schemas, Hono routes, Drizzle queries, and React hooks/components.

```text
Browser (React 19 + TanStack Query + dnd-kit)
   │  Typed Hono RPC (hc<AppType>) over HTTPS
   ▼
Cloudflare Worker (Single Deployment)
   ├── Static Assets (Vite SPA bundle — served at edge)
   └── /api/* → Hono Router
        ├── Request-Scoped Middleware (Drizzle D1 + Better Auth Session)
        ├── Domain Modules (workspaces, boards, lists, tasks, comments)
        └── Cloudflare D1 (SQLite)  [+ R2 & Durable Objects in Wave 3]
```

## 2. End-to-End Type Safety via Hono RPC

1. Every Hono route validates input with `@hono/zod-validator` using schemas from `src/shared/validators/`.
2. `src/worker/index.ts` chains routes and exports `export type AppType = typeof apiRoutes`.
3. `src/client/lib/api.ts` creates `export const api = hc<AppType>('/')`.
4. Any change to a backend route path, query param, JSON body, or response shape immediately surfaces as a TypeScript error in the React app during `pnpm typecheck`.

## 3. Cloudflare D1 & Per-Request Dependency Injection

In Cloudflare Workers, `env.DB` is only accessible within a request handler. We **never** instantiate Drizzle or Better Auth at module scope. Instead:

- `src/worker/middleware/db.ts` creates `drizzle(c.env.DB, { schema })` per request and stores it in `c.set('db', db)`.
- All foreign keys use `ON DELETE CASCADE` where appropriate, and all primary keys use **TEXT NanoIDs** so the React client can generate IDs ahead of time for instant optimistic updates.

## 4. Ordering & Drag-and-Drop (Fractional Indexing)

Tasks within a list and lists within a board use a floating-point `position` column (`REAL` in SQLite) spaced by `1024` (`1024, 2048, 3072...`).

- Moving a card between `1024` and `2048` sets its position to `1536` — **a single SQL `UPDATE` statement**.
- If the gap between two adjacent items drops below `0.001` (after ~20 consecutive insertions in the exact same slot), the backend triggers an atomic `db.batch(...)` rebalance to re-space that list cleanly back to `1024, 2048, 3072...`.

## 5. Optimistic UI Pattern

For drag-and-drop and card creation:
1. `onMutate` cancels outgoing board queries, snapshots the current cache, and updates the TanStack Query cache synchronously.
2. `onError` rolls back to the snapshot and displays a non-intrusive toast.
3. `onSettled` invalidates the board query to reconcile with D1.

## 6. Future Realtime Scaling (Wave 3)

D1 does not include native pub/sub. In Wave 3 (`S23`), we attach a **Cloudflare Durable Object (`BoardRoom`)** keyed by `boardId`. When any mutation succeeds in Hono, it fires a lightweight notify call to the board's Durable Object, which broadcasts `{ type: "BOARD_UPDATED", boardId, actorId }` over WebSockets so other clients invalidate their TanStack Query cache immediately.
