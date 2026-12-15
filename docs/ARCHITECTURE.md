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
        ├── Cloudflare D1 (SQLite)           rows: workspaces, boards, lists, tasks, comments, attachments
        ├── File storage: D1 (default) or R2 (ATTACHMENTS)   file bytes, id-only keys
        └── Durable Object (BOARD_ROOM)      one room per board: WebSocket fan-out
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

## 6. Real-Time Sync (Durable Objects)

D1 has no pub/sub, so each board gets a **`BoardRoom` Durable Object** (`idFromName(boardId)`) that holds the board's WebSockets using the Hibernation API (idle boards cost nothing). The design choice is recorded in [ADR-0004](adr/0004-realtime-invalidation-events.md).

- `GET /api/boards/:boardId/ws` requires a session, workspace membership and a same-origin `Origin` header (the session cookie would otherwise let a hostile page open a socket as the victim). Only then is the upgrade handed to the room.
- After every successful mutation the Worker publishes a tiny **invalidation event** (`{ type: "invalidate", scope, taskId? }`, scopes `tasks`, `lists`, `labels`, `comments`, `attachments`, `boards`). Events carry ids only, never content, so clients refetch through the normal permission-checked API and the socket can never leak more than ids. Publishing is best-effort: it never fails or loses a write.
- Clients reconnect with jittered exponential backoff, resync fully after every reconnect, batch invalidations for 150 ms and hold them while the user has a mutation in flight, so a teammate's refetch cannot overwrite an optimistic update.
- Removing a workspace member sends an explicit `kick` to their sockets, which the client treats as a permanent stop (see BUG-009).
- Presence ("N online") is the number of open sockets, so one person with two tabs counts twice.

## 7. File Attachments (D1 or R2)

Attachment metadata lives in D1; the file bytes live in a **configurable backend** behind an `AttachmentStore` interface: chunked BLOBs in D1 (the default, no extra service or payment method) or an R2 bucket. `ATTACHMENT_STORAGE` picks the backend for new uploads and each attachment records where its bytes are, so switching never strands files. See [ADR-0005](adr/0005-r2-attachments-server-side-validation.md) (validation and safe serving) and [ADR-0006](adr/0006-configurable-attachment-storage.md) (the backends).

- Uploads go through the Worker (multipart, 20 files per task; 5 MiB per file on D1, 10 MB on R2) so validation is exact: an allowlist of types, magic-byte checks for images and PDFs, and early `Content-Length` rejection. SVG and HTML are not allowed.
- Files are stored under an id-only key (`attachments/<workspaceId>/<taskId>/<attachmentId>`), never the user's file name.
- Downloads set `X-Content-Type-Options: nosniff`, a locked-down `Content-Security-Policy` and `Cache-Control: private`; only verified images may render inline.
- File bytes are not covered by SQL `ON DELETE CASCADE` on either backend, so every path that deletes tasks (task, list, board) collects keys first and purges them afterwards, grouped by backend. A failed purge orphans data (RISK-10).

## 8. Auth, Roles and Multi-Tenancy

Better Auth (Drizzle D1 adapter, email and password) issues the session. Every board, list, task, label, comment and attachment route goes through a membership helper in `src/worker/lib/permissions.ts` (`getBoardForMember`, `getTaskForMember`, ...), which resolves the resource's workspace and checks the caller is a member (RISK-06). There are two separate role systems. **Workspace roles** (`admin`, `member`) control what someone can do inside one workspace. The **platform role** (`users.role`: `user` or `admin`, plus `users.disabled`) controls the whole app: admin-only routes sit behind `requireSiteAdmin`, a disabled user cannot sign in and loses their sessions, and the first admin is made with `pnpm admin:promote` (see [ADR-0007](adr/0007-platform-roles.md)). Workspace roles are `admin` and `member`; admins manage members, invites and other people's attachments. Cross-tenant references are rejected with 404 (BUG-003, BUG-004).

### App settings and the sign-up gate

App-wide settings live in an `app_settings` table (one JSON value per key), read and written only through `lib/settings.ts`, which validates every value and falls back to the default for a missing, corrupt or wrongly typed row, so a bad row can never break sign-in. The one setting today, `signupEnabled` (default on), is changed by an admin through `PATCH /api/admin/settings` and exposed to the sign-in screen, and nothing else, by the public `GET /api/config`. **The gate** is a Better Auth `before` hook on `/sign-up/email`: when sign-ups are closed it refuses everyone except an email with a valid (not accepted, not expired) workspace invitation, matched case-insensitively and exactly. Accounts an admin creates (S38) do not pass through sign-up, so the gate never applies to them. Every `/api/admin/*` route sits behind `requireSiteAdmin`, applied to the whole group.

### Admin user management

`/api/admin/users` (create, list with search and filters, edit, disable and enable, reset password, impact preview, delete) and `/api/admin/audit` live in the same guarded group. The rules that protect the app from its own admin are enforced where they cannot be skipped: **you cannot delete, demote or disable yourself, and the last enabled administrator can never be removed**, checked inside the SQL of the change itself (a conditional `UPDATE`/`DELETE`), so two admins acting at the same moment cannot leave the app with none. Deleting needs the account's email repeated and shows an impact preview first, because it cascades to the user's own workspaces and everything in them, their comments and uploads elsewhere, and unassigns their tasks; stored files are collected before the rows go and purged afterwards, on either storage backend. Disabling or resetting a password revokes the user's sessions. Created users are hashed with Better Auth's own hasher, so they can sign in at once. Every action is written to an append-only `admin_audit_log` (ids plus email snapshots, never a password or hash, and no foreign keys so history survives deletions). Admin routes return only an explicit column list, never the whole user row.

### The admin dashboard

`?page=admin` (with `?tab=` for Overview, Users, Settings and Audit log) is an admin-only area of the SPA. The Administration link appears in the sidebar only for platform admins, and anyone else who opens the URL sees an "Administrators only" screen; the real protection is on the server (every `/api/admin/*` route answers 403), so hiding the link is a convenience, not security. Server state lives in TanStack Query under one `["admin"]` key that every admin mutation invalidates, so lists, counts and the audit log never disagree. Dialogs share one `Modal` (focus trap, Escape, labelled). Destructive actions are guarded in the UI as well as the API: you cannot disable or delete yourself, delete is disabled until the impact preview has loaded and the account's email has been typed, and closing sign-ups asks for confirmation. Passwords an admin sets are shown once for hand-over and never kept.

### The Account page

`?page=account`, reached by clicking your name in the header, is for every signed-in user. It uses Better Auth's own self-service endpoints rather than new server routes (and `account.test.ts` proves they behave correctly under our configuration): change display name (`/update-user`, which cannot touch email, role or the disabled flag), change password (always with `revokeOtherSessions`, so every other device is signed out), list sessions, sign out one device or all the others. The user's email is read-only here because changing it would need verification the app cannot do yet. The page shows the platform role next to the per-workspace roles and says they are different things.

## 9. One Dataset, Three Views

Board, List and Calendar are three presentations of the same tasks query in the TanStack Query cache, so an optimistic move or a real-time invalidation updates all of them at once. My Tasks is a cross-board query over the caller's assigned tasks, grouped by due date.

## 10. Code Layout

```text
src/shared/      validators (Zod), fractional index, realtime protocol: used by client and Worker
src/worker/      Hono app, middleware, modules/<domain> (routes, tests), db/schema, realtime/BoardRoom, lib/
src/client/      React app, features/<domain> (components, hooks, lib), shared components
scripts/         eval gate, smoke tests, screenshots, GitHub tooling, dev seed, static site generator
docs/            architecture, ADRs, devlog, bug register, tour, screenshots
site/            site assets and committed data snapshots
```

## 11. Environments

Local development runs the real Workers runtime (`pnpm dev`, `wrangler dev`) with simulated D1, R2 and Durable Objects. Production is a single Worker on Cloudflare (`superboard`) with a real D1 database, secrets and the `BoardRoom` Durable Object; attachments are stored in D1 (no R2 needed). How it was set up and how to ship a change is in [DEPLOYMENT.md](DEPLOYMENT.md); what is still unverified is in [KNOWN_GAPS.md](KNOWN_GAPS.md).
