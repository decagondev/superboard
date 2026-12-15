# Living Devlog

A chronological engineering journal recording decisions, progress, surprises, and lessons learned. Add a concise entry at the end of each working session or completed slice.

---

## Entry Template

```markdown
## YYYY-MM-DD — [Slice/Topic] Title
**Slice(s):** `SXX` | **Wave:** Wave X | **Status:** In Progress / Completed

### What Was Built
- Concrete bullet points of shipped code or config.

### Key Decisions & Trade-offs
- Why we chose approach A over approach B.

### Gotchas / Friction
- Anything unexpected (link to `BUGS_AND_MITIGATIONS.md` if applicable).

### Next Up
- Immediate next slice or task.
```

---

## Entry #001 — Project Kickoff & Architecture Blueprint
**Slice(s):** Pre-S01 (Scaffolding) | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Initialized unified Vite + React 19 + Hono + Cloudflare Workers repository layout.
- Defined modular Drizzle ORM schema for Cloudflare D1 (`users`, `workspaces`, `boards`, `lists`, `tasks`, `labels`, `comments`).
- Mapped full product roadmap into **4 Waves**, **8 Epics**, and **24 Vertical Slices (`S01`–`S24`)**.
- Created GitHub Issue templates, PR template, CI workflow, and `scripts/github/bootstrap-github.sh` automation.
- Implemented shared fractional indexing utility (`src/shared/utils/fractional-index.ts`).

### Key Decisions & Trade-offs
- **Single Worker Deployment:** Serving the React SPA via Cloudflare Static Assets alongside `/api/*` Hono routes eliminates CORS headaches and cuts deployment complexity to a single `wrangler deploy`.
- **Hybrid Data Model:** Modeled `tasks` with a nullable `parent_task_id` and `lists` as sections from Day 1 so Wave 1 ships a fast Trello Kanban board while Wave 3 can add Asana List/Calendar views without schema rewrites.
- **No Global DB Singletons:** Enforced per-request Drizzle instantiation via Hono middleware to respect Cloudflare Workers' request-scoped bindings.

### Next Up
- Run `pnpm install`, create the D1 database with `wrangler d1 create taskflow-db`, and execute `./scripts/github/bootstrap-github.sh`.
- Begin **S01 — Walking Skeleton & D1 Health Check**.

---

## Entry #002 — S01: Walking Skeleton & D1 Health Check (#9)
**Slice(s):** `S01` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Fixed worker/client TypeScript boundary (`src/worker/types.ts` explicitly imports `D1Database` from `@cloudflare/workers-types`, resolving `tsc -b` errors across `tsconfig.app.json` and `tsconfig.worker.json`).
- Configured `pnpm-workspace.yaml` (`onlyBuiltDependencies` + `allowBuilds`) so `esbuild`, `workerd`, and `sharp` build cleanly under pnpm v10+/v12.
- Implemented in-memory SQLite-backed `D1Database` test harness (`src/worker/test-utils/d1-mock.ts`) with foreign keys enabled and failing-D1 fault injection.
- Added API integration & regression tests (`src/worker/modules/health/health.routes.test.ts`), typed Hono RPC client smoke test (`src/client/lib/api.test.ts`), and automated eval gate (`scripts/eval/gate.mjs` via `pnpm eval:gate`).

### Key Decisions & Trade-offs
- Used Node's built-in `node:sqlite` (`DatabaseSync`) for `createTestD1()` instead of native `better-sqlite3` to avoid Windows/CI native addon rebuild friction while still testing against real SQLite SQL execution and `PRAGMA foreign_keys = ON`.

### Gotchas / Friction
- Logged `BUG-001` (transitive `AppType` import pulling `D1Database` into client tsconfig) and `BUG-002` (pnpm build script blocking) in `docs/BUGS_AND_MITIGATIONS.md`.

### Next Up
- **S02 — Core Drizzle Schema & Migration Pipeline (#10)**.

---

## Entry #003 — S02: Core Drizzle Schema & Migration Pipeline (#10)
**Slice(s):** `S02` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Generated initial SQLite migration (`drizzle/migrations/0000_fancy_black_queen.sql`) covering all 9 core tables (`users`, `workspaces`, `workspace_members`, `boards`, `lists`, `tasks`, `labels`, `task_labels`, `comments`).
- Verified `pnpm db:generate` and `pnpm db:migrate:local` against local D1 (`wrangler d1 migrations apply taskflow-db --local`).
- Added migration runner test utility (`src/worker/test-utils/migrations.ts`) and relational/cascade integration tests (`src/worker/db/schema/schema.test.ts`).

### Key Decisions & Trade-offs
- Applied generated SQL migrations directly inside `createMigratedTestDb()` so all future API tests exercise the exact migration SQL deployed to D1.

### Next Up
- **S03 — Shared Fractional Indexing Utility & Unit Tests (#11)**.

---

## Entry #004 — S03: Shared Fractional Indexing Utility & Unit Tests (#11)
**Slice(s):** `S03` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Hardened `src/shared/utils/fractional-index.ts` with finite-number and bound-order validation, zero/negative prepend safety, and deterministic `sortByPosition` tie-breaking.
- Expanded `src/shared/utils/fractional-index.test.ts` to 14 unit and regression tests covering start/middle/end insertions, repeated midpoint and head-prepend exhaustion, `needsRebalance` thresholds, and order-preserving rebalance cycles.

### Next Up
- **S04 — Better Auth + D1 Session Middleware & Auth UI (#12)**.

---

## Entry #005 — S04: Better Auth + D1 Session Middleware & Auth UI (#12)
**Slice(s):** `S04` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Extended `src/worker/db/schema/users.ts` with Better Auth columns on `users` plus `sessions`, `accounts`, and `verifications` tables; generated and locally applied `drizzle/migrations/0001_first_captain_flint.sql`.
- Implemented per-request `createAuth(env, db)` factory (`src/worker/lib/auth.ts`) using `drizzleAdapter` (`provider: "sqlite"`), avoiding module-level DB singletons.
- Replaced placeholder `authMiddleware` (`src/worker/middleware/auth.ts`) with Better Auth session resolution + `requireAuth` (`401` guard), mounted `/api/auth/*` and `/api/me`, and protected `/api/boards/*` and `/api/tasks/*`.
- Added React Better Auth client (`src/client/lib/auth.ts`), shared Zod auth validators (`src/shared/validators/auth.ts`), and Login/Signup screen (`src/client/features/auth/AuthScreen.tsx`) wired into `src/client/App.tsx`.
- Added end-to-end Better Auth + D1 integration tests (`src/worker/modules/auth/auth.test.ts`).

### Next Up
- **S05 — Workspace Creation, Listing & Switcher (#13)**.

---

## Entry #006 — S05: Workspace Creation, Listing & Switcher (#13)
**Slice(s):** `S05` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Added Better Auth `databaseHooks.user.create.after` in `src/worker/lib/auth.ts` to atomically provision a personal workspace and `admin` membership via `db.batch()` on first signup.
- Implemented `GET/POST /api/workspaces` and `GET /api/workspaces/:workspaceId` (`src/worker/modules/workspaces/workspaces.routes.ts`) + `createWorkspaceSchema` (`src/shared/validators/workspace.ts`).
- Added workspace membership & board access guards (`src/worker/lib/permissions.ts`) and enforced them across `boards.routes.ts` and `tasks.routes.ts` (resolving `RISK-06` IDOR exposure).
- Added React workspace hooks (`useWorkspaces`, `useCreateWorkspace`), `Sidebar` switcher component, and `App.tsx` active workspace persistence.
- Added integration & cross-tenant IDOR regression tests (`src/worker/modules/workspaces/workspaces.routes.test.ts`).

### Next Up
- **S06 — Workspace Member Invites & Roles (#14)**.

---

## Entry #007 — S06: Workspace Member Invites & Roles (#14)
**Slice(s):** `S06` | **Wave:** Wave 0 | **Status:** Completed

### What Was Built
- Added `workspace_invites` table (unique token, role, 7-day expiry, `accepted_at`) and migration `0002_silly_champions.sql`.
- Added `requireWorkspaceAdmin` guard (`src/worker/lib/permissions.ts`) and admin-only routes: `PATCH /api/workspaces/:id`, `POST /:id/invites`, `PATCH/DELETE /:id/members/:userId`.
- Added `GET /:id/members` (members for all members, pending invites for admins only), `GET /invites/pending` and `POST /invites/:token/accept` for the invitee.
- Added `WorkspaceMembersPanel` (member list with roles, invite form, role change, removal, pending-invite accept) and TanStack Query hooks; mounted in `App.tsx`.
- Added 5 integration/regression tests (invite smoke flow, wrong-email/expired/unknown token, admin-only middleware, owner protection and post-removal access revocation, payload validation).

### Key Decisions & Trade-offs
- Invite-link model (token returned to admin, matched on invitee email) instead of sending email, since no mail provider exists yet. Email delivery is deferred.
- The workspace owner can never be removed or demoted, so a workspace always keeps an admin.
- Accepting binds to the signed-in user's email, so a leaked token alone is not enough (see RISK-07).

### Next Up
- **S07 — Board CRUD (#15)**.

---

## Entry #008 — S07: Board CRUD, Color Themes & Favorites (#15)
**Slice(s):** `S07` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Extended `src/worker/modules/boards/boards.routes.ts` with `GET /:boardId`, `PATCH /:boardId` (name, color, `isFavorite`) and `DELETE /:boardId`; board lists are now ordered favorites-first, then by creation time. No migration was needed, since `color` and `is_favorite` already existed from S02.
- Added `updateBoardSchema` (partial, at least one field, hex colour validation) and trimmed names in `createBoardSchema`.
- Added `useBoards` / `useCreateBoard` / `useUpdateBoard` / `useDeleteBoard` hooks, a `BoardDashboard` (colour-accented board cards, colour picker, star toggle, admin delete) and a "Starred boards" section in the `Sidebar`.
- Added shared test helpers (`src/worker/test-utils/api.ts`) and 5 tests (validator unit tests, lifecycle smoke, cross-tenant regression, member vs admin permissions, 404/401).
- Added `scripts/github/ticket.py`, the helper used to move tickets (start / done) on the Gravity delivery project.

### Key Decisions & Trade-offs
- Favorite is a per-board flag shared by the workspace, not per user. A per-user favorites table is deferred until requested.
- Any workspace member can create, rename, recolour and star boards; only admins can delete, because delete cascades to lists and tasks.
- All board routes resolve access through `getBoardForMember`, so the RISK-06 guard is shared.

### Next Up
- **S08 — Lists CRUD (#16)**.

---

## Entry #009 — S08: List CRUD & Inline Column Renaming (#16)
**Slice(s):** `S08` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Added `src/worker/modules/lists/lists.routes.ts`: `GET /api/lists?boardId=`, `POST`, `PATCH /:listId` (title and/or position) and `DELETE /:listId`, ordered by fractional `position` with an `id` tie-break. New lists are appended with `getPositionBetween(lastPosition, null)`, so the shared S03 utility is the single source of position maths.
- Added `getListForMember` to `permissions.ts` (list → board → workspace membership) so lists follow the same RISK-06 guard as boards.
- Added `createListSchema` / `updateListSchema` validators, `useLists` hooks, `EditableListTitle` (click to rename, saves on blur or Enter, Escape cancels, empty or unchanged is a no-op), `BoardView` (columns, empty-board prompt, add list) and board navigation from the dashboard to the board view in `App.tsx`.
- Added 5 tests (validators, ordering/rename/delete smoke, validation errors, cross-tenant regression, member access and board-delete cascade).

### Key Decisions & Trade-offs
- The ticket's user story says "archive" but its acceptance criteria say `DELETE`. Implemented `DELETE` (hard delete, cascading to the list's tasks). A soft-archive flag needs a schema change and is deferred.
- `PATCH` accepts a raw `position` so S10/S12 drag-and-drop and rebalancing can reuse it. Rebalancing is not applied here.
- Any workspace member can manage lists, matching the board permissions from S07.

### Next Up
- **S09 — Task Quick-Add, Inline Completion & Deletion (#17)**.

---

## Entry #010 — S09: Task Quick-Add, Inline Completion & Deletion (#17)
**Slice(s):** `S09` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Rewrote `src/worker/modules/tasks/tasks.routes.ts`: added `GET /api/tasks?boardId=`, `PATCH /:taskId` (title / `isCompleted`) and `DELETE /:taskId`; `POST` now appends with `getPositionBetween` when no position is supplied. Added `getTaskForMember` to `permissions.ts`.
- Added `updateTaskSchema`, made `createTaskSchema.position` optional and trimmed titles.
- Added `useTasks` hooks with a shared optimistic-mutation helper (snapshot in `onMutate`, restore in `onError`, invalidate in `onSettled`, per RISK-04). Create uses a client-generated NanoID so the card renders instantly. Added `TaskCard` (checkbox toggles `is_completed`, hover delete), `TaskComposer` (Enter adds and keeps focus, Escape clears) and wired them into `BoardView`.
- Added 7 tests (validators, quick-add/toggle/delete smoke, validation + duplicate id, cross-tenant regression, BUG-003 and BUG-004 regressions, member access + cascade).

### Bugs Found & Fixed
- **BUG-003:** `POST /api/tasks` only authorised `boardId`, so a caller could attach a task to any list id, including a list in another workspace.
- **BUG-004:** `PATCH /api/tasks/:id/move` accepted any `targetListId`, so a task could be moved into another tenant's list.
- Both now require the list to belong to the task's board (404 otherwise). Both are logged in `BUGS_AND_MITIGATIONS.md`.

### Key Decisions & Trade-offs
- A client-supplied task id that already exists returns `409` rather than 500, since the client ids are untrusted.
- Task deletion is permitted to any workspace member. Revisit with finer permissions in a later wave if needed.

### Next Up
- **S10 — Within-Column & Cross-Column Task Drag-and-Drop (#18)**.

---

## Entry #011 — S10: Within-Column & Cross-Column Task Drag-and-Drop (#18)
**Slice(s):** `S10` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Added `@dnd-kit` drag-and-drop to the board: `BoardView` hosts a `DndContext` (pointer sensor with a 6px activation distance so checkbox and delete clicks still work, plus a keyboard sensor), `ListColumn` is a droppable `SortableContext` (so empty lists accept drops), `TaskCard` is sortable, and a `DragOverlay` shows the card being dragged.
- Extracted the drop maths into a pure `computeMove` / `applyMove` (`src/client/features/tasks/lib/move.ts`): it derives `prevPosition` / `nextPosition` from the neighbours in the target list and uses the shared S03 `getPositionBetween`. It returns `null` for no-op drops.
- Added `useMoveTask` on top of an exported `optimisticTaskOptions` factory (snapshot, rollback and invalidate per RISK-04). A failed move restores the previous cache and raises an error toast via the new `src/client/lib/toast.tsx` (`ToastViewport` mounted in `App.tsx`). Every task mutation now shows a toast on failure.
- `moveTaskSchema` now rejects non-finite positions and inverted bounds (`prevPosition > nextPosition`).
- Added 11 tests: `computeMove` unit tests, optimistic apply and rollback+toast regression, and API move persistence (within-list, cross-list, `rebalanceRequired`, inverted bounds, 404).

### Bugs Found & Fixed
- **BUG-005:** the move endpoint returned a 500 when `prevPosition > nextPosition`, because `getPositionBetween` throws. It is now a 400 at validation.

### Key Decisions & Trade-offs
- The server recomputes the position from `prev` / `next` rather than trusting a client position, so the client-computed value is only used for the optimistic render. Both use the same function, so they agree.
- The cross-list drop placeholder is shown by the `DragOverlay` plus a highlighted target column, not a live gap in the target list.
- Rebalancing when `rebalanceRequired` is true is still the next slice's job (S12 per RISK-03). The flag is returned and tested here.
- **Verification gap:** there is no browser/E2E harness yet, so the pointer and keyboard interaction itself was verified only through typecheck, the production build, and the extracted pure logic and rollback tests. A manual drag check in the browser is still outstanding.

### Next Up
- **S11 — Column Reordering via Drag-and-Drop (#19)**.

---

## Entry #012 — S11: Column Reordering via Drag-and-Drop (#19)
**Slice(s):** `S11` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Added `PATCH /api/lists/:listId/move` (`prevPosition` / `nextPosition` in, server-computed `position` and `rebalanceRequired` out) with a `moveListSchema` that enforces finite, ordered bounds, guarded by `getListForMember`.
- Added `src/shared/utils/reorder.ts` (`computeReorder` / `applyReorder`), a generic single-collection drop calculator shared by the client and tests.
- Extracted the optimistic cache pattern into `src/client/lib/optimistic.ts` (`optimisticMutationOptions`). `optimisticTaskOptions` and the new `optimisticListOptions` are thin wrappers, so tasks and lists share one snapshot / rollback / toast / invalidate path.
- `ListColumn` is now a horizontal sortable (`col:` ids, grip handle as the activator so click-to-rename and card drags are unaffected). `BoardView` uses a custom collision detector: list drags only collide with columns (`closestCenter`), card drags ignore columns (`closestCorners`). Added `useMoveList` and a list drag overlay.
- `useLists` now returns a typed, mapped `ListItem[]` cache and the board sorts by `position` at render time, so optimistic reorders show immediately.
- Added 11 tests: `computeReorder` unit tests, API move persistence, validation and rebalance flag, a cross-tenant move regression, and optimistic apply and rollback+toast for lists.

### Key Decisions & Trade-offs
- Used a drag handle for columns rather than the whole column, because the column body holds draggable cards and editable text.
- Same verification gap as S10: the pointer and keyboard interaction has not been exercised in a real browser. Pure logic, API and rollback paths are covered.

### Next Up
- **S12 — Fractional Index Rebalancing Safeguard (#20)**.

---

## Entry #013 — S12: Fractional Index Rebalancing Safeguard (#20)
**Slice(s):** `S12` | **Wave:** Wave 1 | **Status:** Completed

### What Was Built
- Added `src/shared/utils/rebalance.ts` (`planRebalance`): given the target collection's siblings, the moved id and the `prevPosition` it was dropped after, it returns the full re-spaced plan at clean multiples of `POSITION_STEP` (1024). Siblings are ordered with the id tie-break, so exact duplicate positions are healed deterministically.
- `PATCH /api/tasks/:id/move` and `PATCH /api/lists/:id/move` now check `needsRebalance` after computing the midpoint. When it trips, the whole target list (tasks) or board (lists) is re-spaced in a single atomic `db.batch()`, with the moved task also taking its new `listId`. Otherwise the cheap single-row update is kept.
- The response now reports `rebalanced` (replacing `rebalanceRequired`) and the final stored `position`. Clients already invalidate on settle, so they pick up the new positions without extra wiring.
- Added 9 tests, including the slice's eval gate: 40 consecutive inserts between the same two neighbours for both tasks and lists, asserting after every step that the visual order is exact and strictly increasing, and that a rebalance occurs and yields exact `n × 1024` positions. Also covered: cross-list rebalance leaving the source list untouched, healing identical positions, and the planner's unit cases.
- Mutation check: with the rebalance branch disabled, the 40-insert regression fails (`expected 0 to be greater than 0`), so the test genuinely guards the behaviour.

### Key Decisions & Trade-offs
- The insertion point is derived from `prevPosition` (count of siblings at or before it), not from the colliding midpoint, so ties and stale neighbours cannot reorder items.
- Lists rebalance across the whole board and tasks across the whole target list. Subtasks (S14) share a list today; revisit scoping when they land.
- A rebalance rewrites every row in the target list. That is acceptable because it is rare (about every 20 repeated insertions in the same gap) and bounded by list size.

### Next Up
- **S13 — Task Detail Slide-Over (Description, Priority, Due Date) (#21)**.

---

## Entry #014 — S13: Task Detail Slide-Over (Description, Priority, Due Date) (#21)
**Slice(s):** `S13` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- Extended `PATCH /api/tasks/:taskId` and `updateTaskSchema` with `description` (markdown, max 10,000 chars, blank stored as `null`), `priority` (`low` / `medium` / `high` / `urgent`, exported as `TASK_PRIORITIES`) and `dueDate` (`YYYY-MM-DD`, validated as a real calendar date, stored as UTC midnight). No migration was needed: the columns exist from S02.
- Added `TaskDrawer`, a URL-synced slide-over (`role="dialog"`, closes on Escape, backdrop or ×). Title, priority, due date and completion save on commit via optimistic PATCH; the description has Write and Preview tabs and saves on blur. Board cards now show a priority badge (hidden for `medium`), a due chip (overdue / today / upcoming) and a description marker, and the card title opens the drawer.
- Added `src/client/lib/url-state.ts` (`useSearchParam`, built on `useSyncExternalStore` + `popstate`). The open board and task now live in `?board=` and `?task=`, so deep links and the back button work, and stale ids are dropped once data has loaded. `App.tsx` derives the open board from the cached boards list instead of component state.
- Added `Markdown` (`react-markdown`, new dependency): raw HTML is shown as inert text and `javascript:` URLs are stripped, and links open with `noopener`.
- Extended the task cache (`TaskItem`) with the new fields, added `applyTaskPatch` (mirrors the server's normalisation for optimistic updates) and `useUpdateTask`.
- Added 14 tests: validators, API persistence/partial update/clearing/invalid input/cross-tenant, due-date helpers, `applyTaskPatch` + rollback, and markdown XSS regressions.

### Key Decisions & Trade-offs
- Due dates are calendar dates, not instants. They are stored at UTC midnight and compared by `YYYY-MM-DD` so a timezone can never flip a card to overdue early.
- Stored markdown is not sanitised at write time; it is rendered safely at read time. A test pins that the API keeps it verbatim and the renderer neutralises it.
- The board task list returns full descriptions. Fine at current scale; move to a lazy detail fetch if boards grow large.
- Same verification gap as S10/S11: the drawer itself (focus handling, date picker, tabs) has not been exercised in a real browser.

### Next Up
- **S14 — Subtasks / Checklists (parent_task_id) (#22)**.

---

## Entry #015 — S14: Subtasks / Checklists (parent_task_id) (#22)
**Slice(s):** `S14` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- Subtasks are ordinary `tasks` rows linked by `parent_task_id`. `POST /api/tasks` now validates the parent (same board, not itself a subtask, same list as the child) and appends the new row among its siblings only, so a checklist never disturbs column positions.
- `DELETE /api/tasks/:id` removes the parent's subtasks and the parent in one `db.batch()`. `PATCH /:id/move` rejects moving a subtask (400) and re-points the children's `list_id` in the same batch when a parent moves. The S12 rebalance sibling query now excludes subtasks.
- Client: `TaskItem.parentTaskId`, `lib/subtasks.ts` (`topLevelTasks`, `subtasksOf`, `subtaskProgress`), column rendering and drag maths use top-level cards only, cards show a `☑ 2/5` progress chip, and `TaskDrawer` has a checklist (add with Enter, toggle, delete, progress bar). Parent deletion is optimistic and removes the children from the cache too. A `?task=` pointing at a subtask is treated as stale and cleared.
- Added 9 tests: helper unit tests, create/toggle/delete smoke, nesting / wrong-list / foreign-parent / cross-tenant rejection, cascade-delete with no orphans, move-with-parent + list-delete cascades, and a rebalance-isolation regression (mutation-checked: it fails if the subtask filter is removed).

### Key Decisions & Trade-offs
- **No FK on `parent_task_id`.** SQLite cannot add a constraint to an existing column without rebuilding the table, which is risky on D1, so integrity is enforced in the API and logged as RISK-08.
- Subtasks always share the parent's `list_id`. This keeps the existing list/board `ON DELETE CASCADE` correct, at the cost of syncing children when the parent moves.
- Checklists are one level deep and are not draggable or reorderable yet. Subtasks cannot be opened as cards, and their own priority, due date and description are ignored by the UI.
- Same verification gap as earlier UI slices: the drawer checklist has not been exercised in a real browser.

### Next Up
- **S15 — Board Labels & Multi-Tag Assignment (#23)**.

---

## Entry #016 — S15: Board Labels & Multi-Tag Assignment (#23)
**Slice(s):** `S15` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- New `/api/labels` module: `GET ?boardId=`, `POST`, `PATCH /:labelId`, `DELETE /:labelId`, guarded by a new `getLabelForMember` (label → board → workspace membership). Names are 1–30 chars, colours are `#rrggbb`, and names are unique per board case-insensitively (409). No migration: `labels` / `task_labels` exist from S02.
- `PUT /api/tasks/:taskId/labels` replaces a task's label set (deduplicated, max 50) in one `db.batch()`. `GET /api/tasks` now returns `labelIds` for each task from a single join.
- Client: `useLabels` CRUD hooks, `useSetTaskLabels` (optimistic with rollback + toast), `LabelPill` (tinted background + coloured text), pills on Kanban cards, and a `LabelPicker` in the drawer (toggle chips, plus a Manage panel to create, rename, recolour and delete labels). Deleting a label also invalidates the task list because assignments cascade server-side.
- Added 10 tests: validators, CRUD smoke, validation and case-insensitive uniqueness, cross-tenant regression, member access and board/label cascades, assignment replace-set semantics, the foreign-label injection regression, and pill/picker rendering (including escaping of hostile names).

### Bugs Found & Fixed
- None found in existing code this slice. The new assignment endpoint was written with the BUG-003 lesson up front: every submitted label id must belong to the task's own board, otherwise the whole request is rejected (404) and the existing set is untouched.

### Key Decisions & Trade-offs
- Assignment is replace-set (`PUT`) rather than add/remove endpoints, so the multi-select UI needs one idempotent call and the optimistic cache update matches the server exactly.
- Uniqueness is checked in the API, not with a unique index, to avoid another migration for now. Two simultaneous creates could in theory both pass; low impact, and a unique index on `(board_id, lower(name))` can be added later.
- Labels are board-scoped, so renaming or recolouring one updates every card on that board at once.
- Same verification gap as earlier UI slices: pills and the picker have not been exercised in a real browser.

### Next Up
- **S16 — Task Assignees & Member Avatars (#24)**.

---

## Entry #017 — S16: Task Assignees & Member Avatars (#24)
**Slice(s):** `S16` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- `PATCH /api/tasks/:taskId` accepts `assigneeId` (a user id, or `null` to unassign). The assignee must be a member of the task's workspace, otherwise `400`. No migration: `tasks.assignee_id` exists from S02 (`ON DELETE SET NULL`).
- Removing a member (`DELETE /api/workspaces/:id/members/:userId`) now clears that user's assignments on this workspace's boards in the same `db.batch()` as the membership delete. Assignments in other workspaces are untouched.
- Client: `Avatar` (initials on a stable per-user colour), `initials` / `avatarColor` helpers, an Assignee select in `TaskDrawer` populated from `useWorkspaceMembers`, and the assignee avatar on Kanban cards. `BoardView` now receives `workspaceId`. A leftover assignee who is no longer a member renders as "Unknown member" instead of breaking.
- Added 6 tests: avatar helper unit and escaping tests, assign/unassign smoke through PATCH, outsider and unknown-user rejection (including self-assign by a non-member), and the removal cleanup regression (mutation-checked: it fails if the cleanup is removed).

### Key Decisions & Trade-offs
- Any workspace member may reassign a task, matching the existing "members edit, admins delete" model.
- Assignment validity is checked at write time. The removal cleanup closes the remaining gap, where membership changes after assignment (RISK-09).
- Avatars are initials only, since users have no image field yet.
- Same verification gap as earlier UI slices: the dropdown and avatars have not been exercised in a real browser.
- Tooling note: a helper named `avatar.ts` collided with `Avatar.tsx` on Windows' case-insensitive filesystem (TS1261), so the helpers live in `initials.ts`.

### Next Up
- **S17 — Task Comments & Activity Feed (#25)**.

---

## Entry #018 — S17: Task Comments & Activity Feed (#25)
**Slice(s):** `S17` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- New `src/worker/modules/comments/comments.routes.ts`, mounted at `/api/tasks`: `GET /:taskId/comments` (joined with the author's name), `POST /:taskId/comments` (`createCommentSchema`: trimmed, 1–5,000 chars) and `DELETE /:taskId/comments/:commentId`. All three resolve access through `getTaskForMember`, so they inherit the RISK-06 workspace guard. No migration: `comments` exists from S02 (`ON DELETE CASCADE` from tasks).
- Author-only delete is enforced on the server: even a workspace admin gets `403` on someone else's comment. The comment lookup is scoped by both `id` and the `taskId` in the URL, so a comment id cannot be targeted through a different task's URL (`404`).
- Client: `useComments` / `useAddComment` / `useDeleteComment` (error toasts, invalidate on settle), `CommentThread` in the drawer (avatar, author, relative timestamp with the full date in the tooltip, delete control shown only to the author, Ctrl+Enter to post, markdown rendered through the safe `Markdown` component), and `formatRelativeTime`.
- Added 8 tests: validator, post/list smoke, validation and 404/401, author-only delete over an admin, task-scoped delete plus cross-tenant regression, verbatim storage and cascade, and `formatRelativeTime` unit tests.

### Bugs Found & Fixed
- **BUG-006 (caught before release):** `created_at` is stored at one-second resolution, so rapid comments tied and fell back to random id order. Comments are now ordered by `created_at`, then SQLite `rowid` (insertion order). The smoke test posts five comments in one second and asserts exact order; swapping the tiebreaker back to `id` makes it fail.

- **BUG-007 (test flake from S16):** the full eval gate failed on the S16 removal regression test. Root cause was a test bug (see the register): it picked `workspaces[0]` for a user who then belonged to two workspaces. Fixed by selecting the personal workspace explicitly; 15 consecutive isolated runs and repeated full-suite runs are clean.

### Key Decisions & Trade-offs
- Delete is strictly author-only per the acceptance criteria. Admin moderation is not included, and comments cannot be edited yet.
- The thread refetches after each post or delete rather than patching the cache. That is fine for a low-frequency interaction and keeps the server's author name and timestamp authoritative.
- "Activity feed" in the ticket title is satisfied by the comment thread only. System events such as "moved to Done" are not recorded.
- Same verification gap as earlier UI slices: the thread UI has not been exercised in a real browser.

### Next Up
- **S18 — Board Filter Bar & Instant Search (#26)**.

---

## Entry #019 — S18: Board Filter Bar & Instant Search (#26)
**Slice(s):** `S18` | **Wave:** Wave 2 | **Status:** Completed

### What Was Built
- `src/client/features/tasks/lib/filter.ts`: a pure filter engine (`parseFilters`, `filtersToParams`, `filterTasks`, `hasActiveFilters`, `countActiveFilters`). Categories combine with AND; within a category, labels and priorities are any-of; free text requires every whitespace-separated term to appear (case-insensitively) in the title, description or a subtask title; assignee supports a user, `me`, and `unassigned`. Priorities are validated against the shared `TASK_PRIORITIES`.
- `FilterBar` (search box, assignee select, priority chips, label chips, "Clear all", and a live "Showing X of Y cards · N filters active" summary) and `useTaskFilters`. Filters live in the URL (`?q=&assignee=&labels=&priority=`), so a filtered view is a shareable link and survives refresh. Text edits use `replaceState` so typing does not flood history; chip and select changes push, so Back undoes them.
- `url-state.ts` gained `useSearchString` and `setSearchParams` (multi-key update in a single history entry that preserves unrelated params such as `board` and `task`). Opening or leaving a board clears the filter params so they never leak into another board.
- Columns render only matching cards and show "No matching cards" when a filter empties them. Drag-and-drop still computes positions from the unfiltered list, so reordering while filtered keeps the true order.
- Filtering is entirely client-side on the already-loaded board, hence "instant". No server, schema or API changes.
- Added 17 tests: filter unit tests (search, assignee/me/unassigned, any-of labels and priorities, combined AND, stale label ids), URL round-trip and sanitising, `url-state` behaviour with a stubbed `window` (single history entry, params preserved, replace vs push), and `FilterBar` rendering (including escaping).

### Key Decisions & Trade-offs
- Label ids in the URL that no longer exist (deleted label, stale link) are ignored rather than hiding every card.
- The text search covers title, description and subtask titles, not comments or label names. Comments would need a server query.
- A newly created card that does not match the active filter is not shown until the filter is cleared. There is no "created but hidden" notice yet.
- Same verification gap as earlier UI slices: the bar itself has not been exercised in a real browser.

### Next Up
- **S19 — Asana-Style Collapsible List View (#27)**.

---

## Entry #020 — S19: Asana-Style Collapsible List View (#27)
**Slice(s):** `S19` | **Wave:** Wave 3 | **Status:** Completed

### What Was Built
- A Board / List view switcher in the board header, synced to `?view=` (`list`; the board is the default, so its URL stays clean). `parseView` falls back to the board for unknown values, so `?view=calendar` is safe until that view exists.
- `ListView`: one collapsible section per list (column order) with a `done/total` pill, `aria-expanded` chevron headers, and a five-column table: Title (checkbox, open-drawer link, subtask progress), Assignee, Due date, Priority and Labels. Subtasks are not rows; they appear as the parent's progress chip. Each section has an inline "Add a card…" composer and an "Add a section…" form sits under the table.
- Inline editing uses the same optimistic hooks as the board (`useUpdateTask`, `useSetTaskLabels`, `useCreateTask`), so both views read and write one TanStack Query cache and edits appear in the other view instantly. Labels are edited through a native `<details>` popover with checkboxes.
- The list view honours the S18 filter bar (the same `visibleTasks`), shows "No matching cards" for emptied sections, and persists which sections are collapsed per board in `localStorage`.
- Pure helpers in `lib/view.ts` (`parseView`, `groupIntoSections`). Client-only: no API or schema changes.
- Added 7 tests: helper unit tests (view fallback, ordering, empty lists, orphan tasks) and `ListView` rendering tests (five columns and section counts, cell contents, collapsed sections, empty and filtered hints, hostile-title escaping).

### Key Decisions & Trade-offs
- The view lives in the URL rather than on `boards.view_default`. That column and a per-user default are left for a later slice (S20 needs the `calendar` value).
- List view rows are not draggable; ordering stays in the board view. Sorting by a column is not included.
- Same verification gap as earlier UI slices: inline editing, the label popover and collapse persistence have not been exercised in a real browser. Only static rendering is covered.

### Next Up
- **S20 — Monthly Calendar View (#28)**.

---

## Entry #021 — S20: Monthly Calendar View (#28)
**Slice(s):** `S20` | **Wave:** Wave 3 | **Status:** Completed

### What Was Built
- A third view, **Calendar**, in the board header switcher (`?view=calendar`), with the month in `?month=YYYY-MM` (invalid values fall back to the current month; "Today" clears the param). `parseView` now accepts `calendar` and still falls back to the board for unknown values.
- `features/calendar/lib/calendar.ts`: pure date maths on UTC `YYYY-MM-DD` keys, the same representation S13 uses for due dates, so a timezone can never move a task to another day. It covers a stable 6×7 `monthGrid` (leap years and month-length edges), `shiftMonth` across year boundaries, `parseMonth` / `formatMonthParam`, `groupByDueDate` (card order, undated skipped) and `resolveDrop`, which maps a drop target to a new due date (or a no-op for the same day, unknown targets or impossible dates like `2026-02-31`).
- `CalendarView`: month grid with weekday headers, today highlight, priority-coloured chips (click opens the shared task drawer), days with more than three tasks collapse behind "+N more", and padding days from adjacent months show their tasks too. Dragging a chip to another day sets `due_date` through the existing optimistic `useUpdateTask`, so the card also moves in the Board and List views at once. A "No due date" panel lists undated cards and doubles as a drop zone: dropping there clears the date, and dragging from it schedules the card.
- Honours the S18 filters (same `visibleTasks`); subtasks are never shown. Client-only: no API or schema changes (the `dueDate` PATCH validation from S13 already rejects invalid dates).
- Added 16 tests: 10 date-maths and `resolveDrop` unit tests (leap years, 6-week grid invariants, year-boundary shifts, malformed params, impossible dates, no-op drops) and 6 `CalendarView` rendering tests (grid, placement and ordering, today marker, unscheduled zone, "+N more", escaping, leap day), plus updates to the `parseView` test.

### Bugs Found & Fixed
- Caught in review before commit: the "No due date" drop zone called `useDroppable` in the same component that renders `<DndContext>`, i.e. outside the context, so it would never have registered as a drop target and clearing a date by drag would silently do nothing. It is now its own child component. A static render test cannot detect this class of bug, which is one more reason a real-browser pass is on the list (see below).

### Key Decisions & Trade-offs
- Weeks start on Sunday and the grid is always six rows. A locale-aware first day of the week is not included.
- Dates are calendar days with no time of day, so there are no all-day versus timed events and no multi-day ranges.
- **Verification gap, now explicit:** the drag-to-reschedule interaction (pointer and keyboard) has been exercised only through its pure logic and static renders. dnd-kit needs real layout for collision detection, which jsdom cannot provide. A manual or real-browser smoke pass over all drag, drawer and view interactions (S10 to S20) is still outstanding and is planned for the end of the wave.

### Next Up
- **S21 — My Tasks Cross-Board Inbox (#29)**.

---

## Entry #022 — S21: My Tasks Cross-Board Inbox (#29)
**Slice(s):** `S21` | **Wave:** Wave 3 | **Status:** Completed

### What Was Built
- `GET /api/tasks/me?today=YYYY-MM-DD[&includeCompleted=true]` returns the caller's assigned top-level tasks across every board and workspace, grouped into `overdue`, `today`, `upcoming` and `noDate`, with the board name and colour, list title and workspace name on each item. The query is joined through `workspace_members`, so only boards in workspaces the caller currently belongs to are visible. Completed tasks are hidden by default.
- `src/shared/utils/inbox.ts` (`bucketFor`, `groupInbox`): the bucketing and ordering live in a shared pure module. Buckets compare calendar dates, never instants. Overdue and Upcoming sort by date then urgency, Today and No date by urgency, with ties broken on id.
- The server cannot know the user's time zone, so the client sends its local calendar date as `today` (validated by the same real-calendar-date schema as due dates; the server UTC date is the fallback).
- Client: a "My Tasks" entry in the sidebar (`?page=my-tasks`), `useMyTasks`, `InboxList` (grouped sections, board and list context, due date, priority, open-task highlight, "all caught up" state) and `MyTasksPage`.
- **Drawer without losing context:** the drawer wiring moved out of `BoardView` into a self-contained `TaskDrawerContainer` (task, lists, labels, members, session and every mutation), now used by both the board and the inbox. The inbox remembers the open task in state rather than deriving it from the list, so completing or reassigning a task inside the drawer does not make the drawer vanish mid-edit, and the list underneath stays put. `?task=` restores it on refresh. Task mutations now also invalidate the inbox cache, so edits made anywhere refresh it.
- Added 15 tests: grouping and sorting unit tests, 4 API tests (cross-board and cross-workspace grouping, exclusion of completed tasks, subtasks, other people's and unassigned tasks, a membership-scoping regression, query validation and auth), `InboxList` rendering, the cross-cache invalidation test, and two tests for the D1 adapter fix below.

### Bugs Found & Fixed
- **BUG-008:** the first run of the new join query returned the list's title as the task title. The cause was the in-memory D1 test adapter, not production: its `raw()` rebuilt positional rows from object keys, so duplicate column names in a join (`tasks.title` and `lists.title`) collapsed. Real D1 is positional and would have been correct. The adapter now uses `node:sqlite` array mode (with a fallback for older runtimes) and has its own regression test. Without this fix, tests would have disagreed with production on any join with duplicate column names.

### Key Decisions & Trade-offs
- The inbox lists top-level tasks only. The assignee UI exists only for top-level cards, and subtasks cannot be opened as drawers. Subtasks are filtered defensively even if one is assigned in the database.
- Counts and groups are computed on the server, but the client refetches rather than patching the inbox cache, since an edit can move a task between buckets or out of the inbox entirely.
- Same verification gap as earlier UI slices: the sidebar entry, the inbox, and the drawer-from-inbox flow have not been exercised in a real browser.

### Next Up
- **S22 — Cloudflare R2 File Attachments (#30)**.

---

## Entry #023 — S22: Cloudflare R2 File Attachments (#30)
**Slice(s):** `S22` | **Wave:** Wave 3 | **Status:** Completed

### What Was Built
- **Storage:** an `ATTACHMENTS` R2 bucket binding in `wrangler.jsonc` (typed as optional on `Bindings`, so an environment without a bucket returns `503` instead of crashing) and a new `attachments` table with migration `0003_dear_goblin_queen.sql` (applied and verified on wrangler's local D1).
- **API** (`/api/tasks/:taskId/attachments`): `GET` list (with uploader name), `POST` multipart upload, `GET .../:id/download`, `DELETE .../:id`. Every route goes through `getTaskForMember`, so it inherits the RISK-06 workspace guard. Downloads and deletes are scoped by both attachment id and the task id in the URL.
- **Upload validation** (`src/shared/validators/attachment.ts`, shared by client and server): 10 MB limit, 20 files per task, allowlist of image / PDF / text / CSV / zip / Office types, and an early `Content-Length` rejection before the body is buffered. SVG and HTML are deliberately not allowed. Declared image and PDF types are verified by magic bytes, so a renamed HTML file cannot be stored as a "png" (`415`).
- **Safe serving:** objects live under an id-only key (`attachments/<workspaceId>/<taskId>/<attachmentId>`, never the user's file name). Only verified image types can render inline (`?disposition=inline`, used for previews); everything else downloads. Responses carry `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and `Cache-Control: private`. File names are sanitised (basename only, control characters and quotes removed, length capped) so they cannot inject headers.
- **Consistency:** a failed R2 write returns `502` with no row; a failed DB insert deletes the just-written object. Deleting a task (and its subtasks), a list or a board now collects the affected object keys first and purges them from R2 afterwards, because SQL `ON DELETE CASCADE` cannot reach R2 (`lib/attachments.ts`). Delete permission is the uploader or a workspace admin.
- **UI:** `AttachmentsSection` in the task drawer, with a picker plus drag-and-drop, client-side pre-checks (size, type, count) with toasts, image thumbnails that open the inline preview, download links, size, uploader and relative time, and a delete control shown only to those who may use it.
- Added 21 tests: 6 shared validator unit tests, 9 API tests, 6 `AttachmentList` rendering tests and an in-memory R2 test double (`test-utils/r2-mock.ts`). The API tests cover the round trip, id-only keys, every validation failure including spoofed types, the per-task cap, header hardening and injection, cross-tenant and task-scoping regressions, uploader versus admin delete rights, purge on task, list and board deletion (mutation-checked: removing the purge fails it), and storage failures (503, 502, and compensation of a failed insert).

### Bugs Found & Fixed
- The sanitiser's first draft turned `../../etc/passwd` into `" .. etc passwd"` (leading space and dot remnants). Its unit test caught this before release; it now keeps only the basename.

### Key Decisions & Trade-offs
- **Remote infrastructure is not provisioned.** The D1 `database_id` in `wrangler.jsonc` is still a placeholder, so nothing has been deployed or created in the Cloudflare account. Local `wrangler dev` simulates R2 automatically. Before the first remote deploy, run `wrangler r2 bucket create taskflow-attachments`. This is a deploy step and was intentionally not run here.
- Uploads are buffered in the Worker (10 MB cap) so size and magic-byte checks are exact. Streaming direct-to-R2 uploads would need pre-signed URLs and is out of scope.
- R2 cleanup is best-effort: if a purge fails after the rows are gone, objects are orphaned and logged (RISK-10). A periodic reconciliation sweep is a possible follow-up.
- Files are not virus-scanned, and image previews rely on the browser's own decoder.
- Same verification gap as earlier UI slices: the picker, drag-and-drop and previews have not been exercised in a real browser, and nothing has run against real R2 (only the in-memory double).

### Next Up
- **S23 — Real-Time Board Sync via Cloudflare Durable Objects (#31)**.

---

## Entry #024 — S23: Real-Time Board Sync via Cloudflare Durable Objects (#31)
**Slice(s):** `S23` | **Wave:** Wave 3 | **Status:** Completed

### What Was Built
- **`BoardRoom` Durable Object** (`src/worker/realtime/board-room.ts`), one instance per board (`idFromName(boardId)`), using the WebSocket Hibernation API so idle boards cost nothing, with a runtime-handled `ping`/`pong` keep-alive. It is a plain class rather than `extends DurableObject` from `cloudflare:workers`, so the Worker entry stays importable in Node tests. Bound in `wrangler.jsonc` as `BOARD_ROOM` with a SQLite-backed `v1` migration (works on the free plan; the class keeps no storage).
- **Authenticated entry point:** `GET /api/boards/:boardId/ws` requires a session and workspace membership, and checks the `Origin` header against the request host (cross-site WebSocket hijacking, since the session cookie would otherwise authenticate a hostile page). Only then is the upgrade handed to the room, with a server-set `X-Gravity-User` header the room trusts because rooms are reachable only through this Worker.
- **Lightweight invalidation events** (`src/shared/realtime.ts`): `{v, type:"invalidate", scope, taskId?, workspaceId?, by?}` with scopes `tasks`, `lists`, `labels`, `comments`, `attachments` and `boards`. Events carry no titles or bodies, so clients refetch through the normal permission-checked API and the socket can never leak more than ids. The room re-serialises every broadcast through the validator, so unknown fields cannot be smuggled through. Every successful task, list, label, comment, attachment and board mutation publishes after the write (`publishChange`), including the extra `tasks` scope for deletes that cascade. Publishing is best-effort: it never fails or loses a write, and with no namespace bound, sync is simply off.
- **Client:** `useBoardRealtime` with an injectable connection manager (`realtime.ts`): jittered exponential reconnect (1 s to 30 s), a heartbeat, a full resync after every reconnect because events may have been missed, and give-up after 12 consecutive failures. Invalidations are batched for 150 ms and deferred while the user has mutations in flight, so a teammate's refetch can never overwrite an optimistic update. A `LiveBadge` in the board header shows Live / Reconnecting / Offline and "N online".
- **Removed members:** removing someone from a workspace now sends a `kick` to every board room in it. The room tells that user's sockets explicitly, closes them with code 4403, and recomputes presence from the remaining sockets. The client treats `kick` as a permanent stop.
- Added 41 tests: protocol parsing and rejection, `scopeToQueryKeys`, backoff, the batcher (coalescing, deferral, bounded deferral, dispose), the connection (reconnect, resync flag, permanent close codes, give-up, heartbeat, kick, no late delivery after `close()`), 10 API tests (an event for every mutation type and cascade, board isolation, nothing published for rejected requests, a failing room never fails a write, no-namespace behaviour, kick fan-out, the upgrade route's auth, membership and Origin rules, spoofed header overwritten) and 11 Durable Object unit tests with fake sockets.
- **Real-runtime verification (new):** `scripts/smoke/realtime.mjs` (22 checks) and `scripts/smoke/attachments.mjs` (11 checks) drive a live local `wrangler dev` (real workerd, real Durable Object, real local R2, real Better Auth sessions) and both pass: `pnpm smoke:realtime`, `pnpm smoke:attachments`. This also closes S22's gap of having only exercised an in-memory R2 double.

### Bugs Found & Fixed
- **BUG-009 (found only by the real-runtime smoke test):** after a member was removed, the room closed their socket but the client was left in `CLOSING` with no `close` event, because neither Node client (undici, `ws`) sees the connection end when the server initiates the close under local `wrangler dev`. That may be a local-proxy artifact, but a removed user's UI must not depend on handshake timing. The room now sends an explicit `kick` message first and the client stops permanently on receiving it.
- **Presence accuracy:** a unit test with a fake that does not drop closed sockets showed the room counted a just-kicked socket. Presence is now computed from the sockets that remain.
- **Stale build output:** the first smoke run failed because `wrangler dev` was serving a stale `dist/taskflow/wrangler.json` without the new binding. Always `pnpm build` before `wrangler dev` after changing `wrangler.jsonc` (documented in `scripts/smoke/*.mjs`).
- A vacuous assertion in my own connection test (`expect(x).toBe(x)`) hid that a socket's late messages were still delivered after `close()`. The handlers now ignore closed or replaced sockets, and the test was made real (mutation-checked).

### Key Decisions & Trade-offs
- Events are invalidation hints, not data, so correctness never depends on WebSocket delivery. The worst case of a dropped event is a refetch on the next focus or mutation.
- No server-side echo suppression: the originator is also notified, costing one extra refetch, in exchange for simplicity and correct behaviour with multiple tabs.
- Closing sockets over `CLOSING` quirks: see BUG-009. Local `wrangler dev` plus Node clients do not complete a server-initiated close; this should be confirmed in a real browser.
- Presence is the number of open sockets, so one person with two tabs counts twice.
- Nothing is deployed. As with R2, the Durable Object namespace and migration are created by the first remote `wrangler deploy`.

### Next Up
- **S24 — Keyboard Shortcuts, Command Palette & Audit Polish (#32)**.

---

## Entry #025 — S24: Keyboard Shortcuts, Command Palette & Audit Polish (#32)
**Slice(s):** `S24` | **Wave:** Wave 3 | **Status:** Completed (real-browser pass outstanding, see below)

### What Was Built
- **Command palette** (`Ctrl/Cmd+K`, also a header button): ARIA combobox + listbox with `aria-activedescendant`, arrow / Home / End / Enter / Esc, focus trapped in the input and restored on close. Pure ranking in `commands.ts` (exact > prefix > word-prefix > substring > fuzzy; every term must match; keywords). Commands: go to a board, My Tasks, all boards, switch view, clear filters, and, once a title is typed inside a board, "Add card "…" to <list>" for each list.
- **`N` shortcut** focuses the first "Add a card…" composer, or opens the palette when none is on screen (calendar view). Guarded: never while typing, with a modifier (Ctrl+N stays the browser's), during IME composition, with auto-repeat, or while a modal dialog is open.
- **Resilience:** a global `ErrorBoundary` (root plus an isolating section boundary around the main content, reset on navigation) with Try again / Reload, and global `unhandledrejection` / `error` handlers that raise one friendly toast (AbortError and CancelledError ignored). Toasts gained `kind` (error = `role="alert"`; success/info = `role="status"`) and 3-second de-duplication of identical messages.
- **Accessibility pass:** an axe-core audit of 13 components, plus drag-and-drop announcements in plain language ("Picked up card Fix login", "…over To Do, position 2 of 4", calendar days as full dates) and screen-reader instructions for the board and calendar; a focus trap for the task drawer that restores focus to the opener; a skip link and `<main>` landmark; per-page document titles; a consistent `:focus-visible` ring in a CSS layer; and `prefers-reduced-motion`.
- **Test infrastructure:** added dev-only `jsdom`, `@testing-library/react`, `/user-event`, `/dom`, `/jest-dom` and `axe-core`. DOM tests opt in per file (`// @vitest-environment jsdom` plus `import "@/test-utils/setup-dom"`), so the Node tests are untouched.
- Added 71 tests: command ranking and building, shortcut rules, announcements, palette keyboard and ARIA behaviour, host integration (shortcut guards, create flow, `?view=`), error boundary, toasts, global handlers, focus trap, drawer focus and Escape layering, and the axe audit.

### Bugs Found & Fixed (all by the new audit)
- **BUG-010 (P1, accessibility):** the Kanban card, the most-used element, carried dnd-kit's `role="button"` on the whole card while containing a checkbox, a title button and a delete button, so screen readers treated those controls as inert. Cards and calendar chips now use a dedicated drag handle (the keyboard activator, labelled "Move card …") while pointer dragging still starts from anywhere on the card, via a shared `DragHandle`.
- **BUG-011 (P1, accessibility):** the list view used `role="row"` with no `table` parent. It is now a proper `table` > `rowgroup` > `row` > `cell` structure with collapsible section rowgroups.
- **BUG-012 (P3):** the task drawer used `role="dialog"` on an `<aside>`, which ARIA does not allow; it is a `<div>` now.
- Layering fix: the drawer ignores an Escape another layer (the palette) already handled, so one Escape no longer closes both.

### Key Decisions & Trade-offs
- **Colour contrast is not verified.** jsdom has no rendering, so axe's `color-contrast` rule is off; it needs a real browser (or Lighthouse).
- **The keyboard-drag flow is not exercised end to end.** dnd-kit needs real layout for collision detection, which jsdom cannot give. What is covered: the handle exists and is named, axe passes on the card, column and calendar chip inside a `DndContext`, and the announcement text is unit-tested.
- Single-key shortcuts are a known accessibility risk (WCAG 2.1.4). `N` is limited to when focus is not in a field, has no modifiers, and the palette (`Ctrl+K`) is the primary path. A setting to turn `N` off is a possible follow-up.
- **Real-browser verification was not possible in this session** (the Chrome extension was not connected). The handle restructure in BUG-010 changes how pointer and keyboard drags start on every card, so a manual pass is the first thing to do next: drag a card between lists with the mouse, repeat with Tab, Space, arrows and Space on the Move button, drag a calendar chip, and check that clicking the checkbox, title and delete button on a card still works and does not start a drag.

### Next Up
- All 24 slices are complete. Suggested follow-ups: the real-browser pass above, provisioning remote infrastructure (D1 id, `taskflow-attachments` bucket, first `wrangler deploy` which also creates the Durable Object), Better Auth email verification (RISK-07), and a colour-contrast audit.

---

## Entry #026 — S25: Rebrand to Superboard, and a Fresh Repository
**Slice(s):** `S25` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **Rebrand:** the product is now **Superboard** (it was TaskFlow). This covers UI text, the page title and document titles, the README and ARCHITECTURE docs, the `superboard` package and Worker, the `superboard-db` D1 database and the `superboard-attachments` R2 bucket (the Vite build output moved to `dist/superboard/`, and the eval gate checks it). `localStorage` keys (`superboard_*`) and custom DOM events (`superboard:*`) were renamed too. Infrastructure was safe to rename because nothing had been deployed yet. Earlier DEVLOG entries still say TaskFlow on purpose; they are the historical record.
- **New repository:** the project now lives in `decagondev/superboard`. The previous repository was left untouched. The 24 slice PRs were replayed into the new one in order, so PR #33-#56 and issues #1-#32 keep their numbers, titles, bodies and merge order. Each replay step verified that the file tree matched the original byte for byte and refused to continue if any commit message or PR body contained attribution. A full mirror of the old repository, with every issue, PR, diff and the old board, is archived outside the repo.
- **Attribution removed:** commit messages previously carried an automated co-author trailer, which showed a second "author" on GitHub. History was rewritten without it and replayed, so no commit, PR body or message in the new repository carries attribution. The standing rule is: commits and PRs are made as the repository owner, with no co-author or "generated with" lines.
- **Tooling:** `scripts/github/ticket.py` now resolves its repository and project board dynamically instead of hard-coding IDs. `scripts/dev/seed.mjs` creates a demo workspace for local development. A real-browser pass over the running app confirmed pointer drag-and-drop, the task drawer, the command palette and the calendar.
- **Planning:** Wave 4 and two new epics were added to the board: **E9 Rebrand & Screenshot Documentation** (S25-S29) and **E10 Devlog Site & v0.1.0 Release** (S30-S35).

### Key Decisions & Trade-offs
- The new repository restarts timestamps: PRs and issues carry today's dates, not the dates the work was done. The original timeline is preserved in the commits' author dates and in this devlog.
- The visible "Cloudflare Workers · Hono RPC · D1 · React" subtitle in the app header was left as is; whether to replace it is a design decision for the site and polish work.
- The site (E10) is deliberately not started yet: its look and approach depend on example sites the owner wants to share first.

### Next Up
- **S26 - Repeatable Screenshot Tooling & Demo Scenario (#62)**.

---

## Entry #027 — S26: Repeatable Screenshot Tooling & Demo Scenario (#62)
**Slice(s):** `S26` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- `pnpm shots` (`scripts/screenshots/`): a manifest-driven capture tool. It starts the app on a throwaway database, seeds the demo workspace anchored to a fixed "today", drives the Chrome or Edge already installed (via `playwright-core`, so no browser download), freezes the browser clock, logs in as a demo user, and writes `docs/screenshots/<id>.png` plus an `index.json` that the docs and site will read. `--only`, `--list`, `--reuse` and `--keep-server` are supported.
- A small declarative step language (goto, click, fill, press, hover, waitFor, scrollTo, `dragHold`/`mouseUp` for a drag in progress, viewport, evaluate) and a validated manifest (kebab-case ids, required captions, known viewports and step kinds). `docs/SCREENSHOTS.md` documents all of it.
- Determinism: a warm-up page load (a cold Vite server re-optimises dependencies on first load), waiting for fonts, blurring the focused element, capturing until two consecutive frames match, and **keeping the committed file when the new capture differs by under 0.05% of pixels** (`pngjs` + `pixelmatch`). Five consecutive runs left the images byte-identical.
- `vite.config.ts` honours `SUPERBOARD_STATE_DIR` to persist local state elsewhere; `scripts/dev/seed.mjs` honours `SEED_TODAY`.
- Two shots prove the pipeline: `sign-in` and `workspace-dashboard`. S27 and S28 add the rest.
- Added 17 tests: 12 for the tool (manifest validation, shot selection, argument parsing, locator building, image comparison including noise tolerance) and 5 ordering regressions.

### Bugs Found & Fixed
- **BUG-013:** the screenshot tool exposed that the workspace member list sometimes showed Grace before Ada. `joined_at` has one-second resolution, so people who join in the same second tie, and the query had no tiebreaker. The same flaw existed in the boards, workspaces, pending-invites and attachments lists (attachments fell back to a random id, so uploads could appear out of order). All five now fall back to insertion order (`rowid`). Mutation checks show the invites and attachments tests catch a missing tiebreaker; the members, boards and workspaces tests pass even without it, because Node's SQLite returns ties in insertion order for small tables. The flip was only visible in the real runtime, where repeated captures went from varying to identical.

### Key Decisions & Trade-offs
- Capturing uses your installed browser, so output varies slightly between machines (fonts, sub-pixel layout). The convention is to capture on one machine and commit; the visual comparison keeps files stable there.
- The capture needs port 5173, so `pnpm dev` must be stopped first. A configurable port would also need `BETTER_AUTH_URL` to follow it.

### Next Up
- **S27 — Capture Core Flows (#63)**.

---

## Entry #028 — S27: Capture Core Flows (#63)
**Slice(s):** `S27` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- Eight screenshots of the core flows, captured by `pnpm shots` and committed with `docs/screenshots/index.json`: `sign-in`, `create-account`, `workspace-dashboard` (members, invite form, board cards, starred sidebar), `board-kanban` (labels, priority, due date, subtask progress, assignee, live badge, view switcher), `board-filtered` (search plus urgent plus the Bug label, with the match count), `board-drag` (a card held mid-drag over another column), `task-drawer` (every section on one tall capture) and `task-comments`.
- The capture tool now runs the **production build** (`pnpm build` then `wrangler dev` against the throwaway database) instead of the Vite dev server. The dev server's React StrictMode opens a second live-sync socket, which made the header read "2 online" for one user. `--no-build` skips the build. New `wide` (1680x960) and `tall` (1680x1500) viewports fit a four-column board and a whole drawer.
- Avatar colour is now derived from the display name instead of the random user id, so a person keeps the same colour across databases (and captures are repeatable).
- Added 2 tests (avatar colour stability and the drawer list label) and extended the screenshot tool's tests for the new viewports and the `--no-build` flag.

### Bugs Found & Fixed
- **BUG-014 (layout):** on a board, the page itself became wider than the window: the filter bar and view switcher ran off the right edge and a horizontal page scrollbar appeared. The main column is a flex child with no `min-width: 0`, so the board's own horizontal scroller could not constrain it. Adding `min-w-0` makes the board scroll inside its container. Found by looking at the first board screenshot, not by any test.
- **BUG-015 (copy):** the task drawer header read "IN IN PROGRESS" (an "in" prefix plus an upper-cased list name). It now reads "LIST · IN PROGRESS", with a regression test.

### Key Decisions & Trade-offs
- Screenshots show the production build, so they reflect what users get. The cost is a build (about 10 seconds) per run.
- The drawer is captured on a tall viewport rather than by scrolling, so it is one complete, honest image.
- The header subtitle "Cloudflare Workers · Hono RPC · D1 · React" still appears in every full-page shot; replacing it is a design decision for the owner.

### Next Up
- **S28 — Capture Views, Power Features & Edge States (#64)**.

---

## Entry #029 — S28: Capture Views, Power Features & Edge States (#64)
**Slice(s):** `S28` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- Eleven more screenshots, bringing the set to 19: `list-view`, `calendar-view` (December 2026 with the "No due date" tray), `my-tasks`, `command-palette` (typing a card title offers "Add card ... to <list>"), `task-attachments` (a real image and a document uploaded through the file input), `realtime-sync` (a second window, signed in as another user, adds a card and the first window shows it with "2 online"), `empty-board`, `failed-move` (the move request is made to fail, the card snaps back and the "put back" toast shows), `error-boundary` (a malformed response makes the board crash into the "Something went wrong" card with the sidebar still intact), `mobile-board` (390x844) and `keyboard-focus` (the visible focus ring on a card's drag handle).
- The capture tool gained the building blocks for those: **companion windows** (a second signed-in user acting while the main window watches), `focus`, `upload`, `failRoute` and `fulfillRoute` (intercept a network call to force an error or a crafted payload), and a step runner that names the failing step in its error. The manifest validator checks companion shots (the companion must be a different user, with non-empty setup and act steps).
- A full run twice in a row produced byte-identical or sub-threshold-noise images (the tool keeps the existing file when fewer than 0.05% of pixels differ).

### Bugs Found & Fixed
- **BUG-016 (mobile layout):** at 390px the Board / List / Calendar switcher was squashed and clipped at the right edge. The board header row did not wrap. The row now wraps and the switcher cannot shrink. Found by looking at the first mobile capture.

### Key Decisions & Trade-offs
- Error and failure states are produced by intercepting the real network calls in the browser rather than by changing app code, so the screenshots show genuine behaviour of the shipped build.
- The real-time shot uses two browser windows against one local worker; it proves the sync end to end but is the slowest capture.
- The layout fix is verified by screenshot only; the jsdom test environment has no layout engine.

### Known gaps
- The header subtitle "Cloudflare Workers · Hono RPC · D1 · React" still shows in every full-page shot (design decision for the owner).
- On the board view the drag screen-reader announcement reads "position 2 of 2" when the list holds three cards; not yet investigated.

### Next Up
- **S29 — Screenshot Tour & README (#65)**.

---

## Entry #030 — S29: Screenshot Tour & README (#65)
**Slice(s):** `S29` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- `docs/TOUR.md`: an illustrated tour of the whole product, six sections (getting in, workspaces and boards, working on cards, other views, live and fast, when things go wrong) with all 19 screenshots, each with its caption, the slice that built the feature and a deep link to that slice's DEVLOG entry.
- The tour is **generated**, not written: `pnpm tour` builds it from `docs/screenshots/index.json` and the DEVLOG headings (`scripts/docs/tour.mjs`), so a re-captured image or a new shot cannot leave the tour stale. Reading order lives in one `GROUPS` list; adding a screenshot without placing it in a group is an error.
- README gains a "See it first" section with a hero image and a link to the tour, and the documentation map lists the tour and the screenshots guide.
- 13 tests (`scripts/docs/tour.test.mjs`): GitHub anchor algorithm, DEVLOG parsing, group validation (unknown, duplicate and missing shots), every screenshot embedded exactly once with its caption, every DEVLOG link resolves to a real heading, the committed `TOUR.md` equals the generated output, the README links the tour, and a size budget on the images.

### Key Decisions & Trade-offs
- "Optimised for size" is enforced as a budget rather than a lossy step: each PNG must stay under 200 KB and the set under 2.5 MB (today the largest is 105 KB and the set is 1.2 MB). The capture tool already writes compressed PNGs at fixed viewport size, and lossy re-encoding would make the diff-based "keep unchanged files" check unreliable.
- Alt text is the shot title; the caption sits beneath the image as visible text, so screen-reader users do not hear it twice.
- DEVLOG deep links use GitHub's heading-anchor rules, verified by a test against the real headings.

### Next Up
- **S30 — Site Foundation (#66)**, the first slice of the devlog website.

---

## Entry #031 — S30: Site Foundation & Design System (#66)
**Slice(s):** `S30` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- A static site generator (`scripts/site/`): repo markdown and data in, plain HTML, CSS and a little JavaScript out in `site-dist/`. `pnpm site:build` builds it, `pnpm site:dev` serves it on port 4321 and rebuilds when `docs/`, `site/` or the generator change, and CI now builds it on every PR. The choice and the alternatives are recorded in **ADR-0003**.
- Design tokens taken from the app: the slate-950 canvas, slate-900 surfaces and the sky-blue accent, Inter-style system type, and a light/dark toggle that defaults to dark like the app, persists in `localStorage` and is applied before first paint so it never flashes.
- Shared layout: sticky header with navigation, Search button and theme toggle; skip link; footer with the version and the **data-snapshot date** (the date of the last commit, so a rebuild of the same commit is byte-identical); responsive down to phone width.
- Client-side search: the build writes `search-index.json` (title, headings, text per page) and a ~60-line matcher ranks title hits above heading hits above body hits, requires every word to match, and is opened with `/` or `Ctrl+K`, navigated with the arrow keys and closed with Escape.
- Pages so far: Home (hero with the kanban screenshot), Tour (rendered from `docs/TOUR.md`, images served from the site) and a 404. Later slices add the devlog, bugs, plan, quality, gallery and engineering notes into the same machinery.
- Relative links to repository files with no page on the site (for example `SCREENSHOTS.md`) render as plain text rather than dead links, because the repository is private.
- `pnpm site:audit`: a real-browser audit (Chrome through playwright-core) running axe **including colour contrast** on every page in both themes at desktop and phone width, checking for horizontal overflow and console errors, then exercising the theme toggle (default, switch, persistence) and search (open with `/`, focus, results, arrow keys, Escape, focus return).

### Tests Added (49)
- `tokens.test.mjs`: the dark palette equals the app's; 14 text/background pairs per theme (28 checks) meet WCAG AA 4.5:1, calculated from the actual CSS variables, so a token change that breaks contrast fails the build.
- `site.test.mjs`: expected files exist; the build is deterministic; footer date and version on every page; current-page nav state; 404 excluded from search; **every internal link, image, script and `#anchor` in the output resolves**; no link to a repository `.md` file; lang, title, skip link, landmarks and exactly one `h1` per page; axe (WCAG A/AA and best-practice, minus contrast) over every built page, mutation-checked with an injected empty button; image alt text; markdown heading ids, link rewriting, table wrapping and escaping; the search ranking and AND semantics; and the dev server's file resolution refusing path traversal.

### Bugs Found & Fixed
- **BUG-017 (search UX):** found by the real-browser audit, not by jsdom: Escape in the search box only cleared the text, so closing took two presses; and the open handler could focus a dialog that was closed while the index loaded. Escape now closes, and the handler re-checks the dialog is open.

### Key Decisions & Trade-offs
- One new dev dependency, `marked`, for markdown; everything else is Node built-ins. Raw HTML in markdown is allowed because the only input is this repository's own reviewed docs.
- Contrast cannot be computed in jsdom, so it is covered two ways: arithmetic on the tokens in the unit tests, and the real-browser audit for rendered pages.
- The footer date is the last commit's date rather than the build time, so the site is reproducible and honestly says which snapshot of the repository it shows.

### Next Up
- **S31 — Devlog Pipeline from Project Docs (#67)**.

---

## Entry #032 — S31: Devlog Pipeline from Project Docs (#67)
**Slice(s):** `S31` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- Every entry in `docs/DEVLOG.md` becomes its own post page at `/devlog/entry-NNN/`: a sticky **entry rail** (Entry N, a Latest badge, the current entry marked), slice, wave and status pills, the entry's own sections (what was built, bugs found, decisions, next up) and previous/next links. Entries are parsed from the markdown at build time, so the site cannot drift from the repo.
- `/devlog/`: the entry index, newest first, each card with its pills and a plain-text summary of the first "What Was Built" bullet, beside a sticky **Where it is now** card: latest entry, slices shipped, waves complete (a wave is complete when every one of its slices has a Completed entry, read from `slices.json`), test count and bugs logged.
- `/bugs/`: the Bugs & Mitigations register generated from `docs/BUGS_AND_MITIGATIONS.md`: stat cards, the bug log as a table (severity and status pills, a "Root cause and fix" disclosure per row), the proactive risk table and the severity rubric. Severity and status **filters** appear once JavaScript runs (they are hidden otherwise, so no-JS visitors just see every row) and a deep link such as `/bugs/#bug-003` always lands on its row.
- Links between documents now resolve: the Tour's "DEVLOG Entry #N" links go to the post pages, `BUGS_AND_MITIGATIONS.md#…` goes to the register; anything unmapped is still plain text.
- Search indexes every post and **each bug and risk individually**, so a search for "same second ordering" lands on BUG-006.
- `pnpm site:snapshot` records the test count (`site/data/quality.json`, committed) by actually running the suite and refuses to record if anything fails. 418 passing in 56 files at this commit. Keeping it a committed snapshot means the site build and CI never need to run the tests.

### Tests Added (24 in `devlog.test.mjs`, 3 audit checks)
- Parser against a fixture (template skipped, slices, wave, status, issue number, "Pre-S01" is not a slice, sections, meta line removed) and against the real files (one page per `## Entry #` heading, numbered consecutively, each with a wave, status and What Was Built).
- Registers: every `BUG-`/`RISK-` row in the markdown is parsed, every bug has a valid severity, cause and fix; status bucketing; wave progress; link mapping.
- Built output: a post for every entry; each has the rail, Latest badge, current marker and prev/next; the index is newest first; the register has a row per bug and risk with the filter data attributes; Tour links hit real posts; search finds bugs; and a changed DEVLOG fixture changes the pages.
- Filters: reveal, hide per severity and status, count text, row-level logic.
- `pnpm site:audit` additionally drives the filters, a deep link and an index card in real Chrome.

### Bugs Found & Fixed
- **BUG-018 (site build):** the first parser treated the template's example heading inside a code fence as a real entry (found by a fixture test, not by the real file, whose template happens not to match). The parser is now fence-aware for entries and sections.
- Real-browser audit flagged horizontal overflow on phone width on seven entry pages (long unbroken code spans) and on the index; fixed with word-breaking and `minmax(0, 1fr)` grids. Not a logged bug as it never shipped.

### Key Decisions & Trade-offs
- **No dates on posts.** The DEVLOG's entries carry numbers, not dates, and the repository history was replayed when the project was renamed, so commit dates would be misleading. Entries show their number, slice and wave instead. Adding a date field to future entries is a small follow-up if wanted.
- Test count is a committed snapshot rather than computed on every build, trading freshness for a fast, dependency-free build; the card states the snapshot date.
- Bugs are a table with a disclosure for cause and fix rather than eight columns of long prose, so the table stays readable and still scans like a register.

### Next Up
- **S32 — Product Tour & Feature Pages (#68)**.

---

## Entry #033 — S32: Product Tour & Feature Pages (#68)
**Slice(s):** `S32` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **Home** is now a dashboard: four stat cards (slices shipped, waves complete, tests passing, bugs fixed or mitigated, each linking to its page), a five-card wave roadmap with progress bars, the latest devlog entry and cards to every section.
- **Plan** (`/plan/` and one page per wave): waves, epics and slices from `slices.json`, joined with the project board and the devlog. Each slice expands to its user story and acceptance criteria and shows its status, size, priority, the GitHub issue, the devlog entry that shipped it and the screenshots that show it. A slice counts as shipped when it has a Completed devlog entry, so the plan cannot claim more than the journal supports.
- **Quality** (`/quality/`): tests by area (API and data, client UI, real-time, shared, accessibility, tooling, site) with bars, the eval gate's steps and the smoke scripts. The gate steps and smoke scripts are read from `scripts/eval/gate.mjs` and `scripts/smoke/` at build time rather than copied into the page.
- **Gallery** (`/gallery/`): all 19 screenshots grouped like the Tour, each with its caption, slice, a devlog link and its real pixel size, so the page does not jump as images load. The existing **Tour** stays as the guided narrative.
- `pnpm site:snapshot` now also records the project board into `site/data/plan.json` (using the owner's own `gh` login) and the per-area test counts into `quality.json`. It records the plan first, then runs the suite, and refuses to record test numbers if any test fails.
- Navigation: Home, Devlog, Plan, Quality, Gallery, Bugs & Mitigations, Tour. Search also indexes every slice and every screenshot.

### Tests Added (18, plus audit coverage of every new page)
- Plan snapshot parsing and ordering, the board/devlog join (a Completed entry wins over a lagging board; unknown slices default to Todo), the committed `plan.json` covering every epic and slice, plan page structure, issue linking on and off, progress bars exposing `role="progressbar"` values, devlog and screenshot cross-links.
- Quality: area assignment (first match wins), per-area sums, gate steps and smoke scripts read from the repo, and the snapshot's areas adding up to its totals.
- Gallery: every screenshot present with its actual pixel size (compared against a real PNG decode); Home: four stat cards, five wave cards, the latest entry; navigation order.
- `pnpm site:audit` (real Chrome, axe including contrast, both themes, desktop and phone) passes on all new pages.

### Bugs Found & Fixed
- Not logged as product bugs; caught before merge: an axe `heading-order` failure on the plan overview (h1 straight to h3), and the Quality stat cards collapsing into a row (a CSS rule meant for the Home links leaked into them). Both found by the checks above or by looking at the screenshots, and fixed.

### Key Decisions & Trade-offs
- **Issue links point at a private repository.** The Plan links each slice to its GitHub issue and the board, as the slice asks, but those links will 404 for anyone without access to the repo. `SITE_LINK_ISSUES=0` renders plain issue numbers instead. To be decided before the site is published (S35).
- The board is a committed snapshot, not a live call, so the build is offline and deterministic; pages state the snapshot date.
- Shipped status comes from the devlog first and the board second, because the devlog is the record that is written as part of each slice's definition of done.

### Next Up
- **S33 — Engineering Notes: Architecture, Testing & Quality Gates (#69)**.

---

## Entry #034 — S33: Engineering Notes: Architecture, Testing & Quality Gates (#69)
**Slice(s):** `S33` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- An **Engineering** section of the site with five pages, all rendered from markdown in `docs/`: *How it works* (architecture), *Decisions* (an ADR index and one page per ADR), *Process* (the delivery method), *Testing* and *Known gaps*, tied together by a sub-navigation.
- **`docs/ARCHITECTURE.md` brought up to date.** It still described real-time sync as "future" and had nothing on R2. It now covers real-time sync as built (Durable Object per board, invalidation events, reconnect and kick behaviour), attachments and R2, auth and multi-tenancy, how the three views share one query, the code layout and what is and is not deployed.
- **Two ADRs recorded retroactively:** ADR-0004 (real-time via Durable Objects and invalidation events) and ADR-0005 (R2 attachments with server-side validation). Each says in its header that it was written in S33 for a decision made in S23 and S22 respectively, with the alternatives that were considered at the time as recorded in the devlog.
- **`docs/TESTING.md`:** seven layers (unit, API and integration, component, axe, smoke against real workerd, real-browser checks, testing the tests), each with the real bugs it caught and what it cannot see. **`docs/KNOWN_GAPS.md`:** deployment, security, accessibility, real-time, product and this site, stated plainly. `docs/METHODOLOGY.md`'s old three-line "testing pyramid" now points at the real thing.
- Search covers every page and ADR; Home and the header link to the section.

### Tests Added (12, plus audit coverage)
- ADR parsing (including CRLF files) and discovery; **every relative link in the engineering docs and ADRs resolves to a site page** (none quietly degrade to plain text; mutation-checked with a bogus link); **every BUG- and RISK- id they mention exists in the register** (mutation-checked); **Known gaps must mention every register item that is Open or pending**, so it cannot silently fall behind the register; the "seven layers" claim matches the document; the built pages, sub-navigation state, architecture-to-ADR links and search entries; code blocks and checklists.

### Bugs Found & Fixed
- Found by the real-browser audit and the structure tests while adding these pages (not product bugs, fixed before merge): code blocks that scroll sideways were not keyboard-reachable (axe `scrollable-region-focusable`), so code blocks are now labelled, focusable regions, numbered so each landmark name is unique (`landmark-unique`; tables got the same treatment); markdown checklists rendered as unlabelled disabled inputs (`label`), so they are now static, labelled marks; ADR cards skipped a heading level; and CRLF line endings on Windows checkouts broke the title stripping on one ADR page (found by the duplicate-h1 test).

### Key Decisions & Trade-offs
- The testing and known-gaps pages are **checked against the register by tests**, not just written: a stale bug id or a forgotten open item fails the build. That keeps honest documentation honest as the project moves.
- Real-browser coverage was credited only for what was actually run (pointer drag, palette, upload, real-time add and the site, via the screenshot tool and the audit). Keyboard drag-and-drop, the member-removal `kick` and the app's colour contrast are listed as still unverified.
- ADRs written after the fact are labelled as such rather than back-dated.

### Next Up
- **S34 — Release v0.1.0 (#70)**.

---

## Entry #035 — S34: Release v0.1.0 (#70)
**Slice(s):** `S34` | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **`CHANGELOG.md`** in Keep a Changelog style: an Unreleased section (the one planned slice that is not done), and 0.1.0 with Added (grouped by wave, one line per slice), Fixed (every resolved or mitigated bug, with its severity and area) and Known issues. It is generated by `pnpm changelog` from the devlog, the plan and the bug register; a slice appears under Added only if it has a Completed devlog entry, and a slice without one is listed as Planned, so the changelog cannot claim work that is not recorded as done. The release date is fixed the first time a version is written, so regenerating never moves it.
- **`docs/RELEASE_CHECKLIST.md`:** prepare, tag and publish, and what to do afterwards, including "never move a published tag; fix forward".
- **GitHub Release notes** built by `pnpm release:notes` from the changelog and `docs/KNOWN_GAPS.md`: the screenshot, the counts, highlights and the known-gaps list. The tag `v0.1.0` and the release are created from the merge commit on `main` as the last step of the checklist, with the kanban screenshot attached.
- The version in `package.json` was already `0.1.0` from the scaffold, so no bump was needed; a test now keeps `package.json`, the changelog's top release and the site footer in step.

### Tests Added (11)
- Changelog structure (Unreleased, the version heading with a date, Added grouped by wave, Fixed, Known issues, link references); every shipped slice and every resolved bug appears; a slice with no Completed entry is listed as Planned and not as Added; `CHANGELOG.md` equals the generated output (stale means failing); the version matches `package.json`; the release notes contain the screenshot, the counts, highlights and the known-gaps headlines taken from `KNOWN_GAPS.md`; the release checklist exists and names the real commands (each must be a script in `package.json`); and the release notes carry no attribution or tooling lines.

### Key Decisions & Trade-offs
- **A 0.1.0 of something that is not deployed.** The release says so in its first paragraph and in its known-gaps list instead of implying a production-ready product. The version is 0.x on purpose.
- The release is created in the private repository only. Whether and when to publish the site (S35) is a separate, explicit decision for the owner.
- Generating the changelog rather than writing it trades some prose polish (slice lines are the devlog's own first bullets, clipped) for the guarantee that it matches the record.

### Next Up
- **S35 — Publish the Site (#71)**, which is prepared but must not be deployed without the owner's explicit go-ahead.

---

## Entry #036 — S35: Publish the Site (#71)
**Slice(s):** `S35` | **Wave:** Wave 4 | **Status:** Completed (publishing itself is gated, see below)

### What Was Built
- **The site is ready to publish and deliberately not published.** `wrangler.site.jsonc` defines a separate assets-only Worker, `superboard-site`, serving `site-dist/`, validated with `wrangler deploy --dry-run`. `pnpm site:deploy` builds and deploys, but **refuses to run without `--owner-approved`** (or `SITE_DEPLOY_APPROVED=yes`) because the site exposes devlog, bug and plan content from a private repository. It builds with `SITE_LINK_ISSUES=0`, so a public build shows plain issue numbers instead of links into the private repo.
- **`.github/workflows/site.yml`** deploys on pushes to `main`, but only when the repository variable `SITE_DEPLOY_ENABLED` is `true` and the Cloudflare secrets exist. Until then it is skipped. The PR workflow still builds the site on every pull request and never deploys; it also now checks that the tour and changelog are current.
- **Security headers** generated with the build into `_headers`: a Content-Security-Policy that allows same-origin resources and exactly one inline script (the theme boot) **by hash**, no framing, `nosniff`, a referrer and permissions policy, and cache rules. The dev server and `pnpm site:audit` apply the same headers, so the audit now fails on any page the policy would break (mutation-checked: removing the hash makes every page report a CSP error).
- **`docs/SITE.md`** (how to build, audit, snapshot and, when approved, publish; and the decisions to make first), README "Project site" section (it says plainly that the site is not published), the release checklist updated, and a "The site is not published" entry in the known gaps.
- Release tooling fix: **`scripts/release/releases.json`** records which slice each release runs through (see BUG-019).

### Tests Added (21 + changelog tests)
- `_headers` parsing and merging; the CSP is locked down and contains the hash of the theme script; **every built page's only inline script is exactly that script**, with no inline handlers, `<style>` blocks or third-party origins; a public build has no links to GitHub and still names the issues; `wrangler.site.jsonc` is an assets-only Worker distinct from the app's, with no bindings; the build output is git-ignored; the deploy script refuses without approval (run for real); the workflow triggers only on `main`, is gated on the variable, uses secrets for credentials and never runs on pull requests.
- Changelog: a slice finished after a release stays Unreleased, several releases split correctly, bugs are filed under the release containing their slice, and release notes extract only the requested version.

### Bugs Found & Fixed
- **BUG-019 (release tooling):** found while preparing this slice, before it could go wrong. The changelog was generated from the current devlog alone, so finishing S35 would have rewritten the contents of the already tagged 0.1.0. Releases now record their boundary.
- The plan page linked the GitHub Projects board even in a no-links build; it now only links when issue links are on.

### Key Decisions & Trade-offs
- **Nothing was deployed and nothing needed the owner's Cloudflare account.** Verification is a dry run, the real-browser audit against the same headers, and tests. A real deploy has not been exercised, which is the one thing left unverified about this slice.
- The deploy gate is two independent switches (approval flag locally, repository variable in CI) so neither a stray command nor a stray merge can publish.
- `style-src-attr 'unsafe-inline'` is allowed (progress-bar widths and table alignment are inline style attributes); scripts have no such exception.

### Next Up
- Epic E10 and Wave 4 are complete. Decisions for the owner: whether and when to publish the site, whether to make the repository public, and whether to delete the old `gravity` repository.

---

## Entry #037 — Post-release: Public Repository and a CI Timeout Fix (#86)
**Slice(s):** Post-S35 (maintenance) | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- The site test files allow 60 seconds per test and hook, which fixes the CI failure described below (BUG-020).
- The plan pages' link to the GitHub Projects board is now its own switch (`SITE_LINK_BOARD=1`), off by default, because the Project (unlike the repository) is still private; issue links stay on, since the repository is public. The deploy command and the site workflow no longer force issue links off.
- Docs updated to match: the known gaps (the site is unpublished; the board is private), `docs/SITE.md`, the release checklist and ADR-0003 no longer describe the repository as private.
- The changelog tooling files a bug with no slice (BUG-020 was found after the release) under Unreleased, with a test.

### What Happened
- S35 was merged while GitHub Actions was blocked by the account's billing limit (private repositories consume paid minutes), so its CI run never started. The same checks had passed locally, but that is not the same as CI passing, and it is recorded here as a gap.
- The owner decided to **make the repository public**, which makes Actions free. Before changing visibility the full pushed history and the working tree were scanned for secrets (tokens, keys, `.env` and `.dev.vars` files, personal paths): nothing was found. The only identity in the commit history is the owner's own, and commit author details become public with the repository.
- With Actions running again, the re-run of CI on `main` **failed**: the all-pages axe test timed out at Vitest's default 5 seconds on a shared runner (BUG-020). The site test files now allow 60 seconds.

### Process slip
- This fix was first pushed **without a ticket**: no issue, no board card, and its commit carried the closed S35 ticket's number. The owner spotted it. Issue #86 was created and put on the board, the commit and PR were corrected, and the rule is now explicit: **every change, including a small fix, gets an issue, a board card and a `Closes #N` PR.**

### Key Decisions & Trade-offs
- Merging S35 on a local gate was a deliberate, disclosed exception, and it did hide a real failure for a few minutes. If CI cannot run, the honest options are to wait or to say clearly that it did not run; this time both happened.
- The site is still **not published**. Making the repository public removes the original reason for the gate (private content), but the deploy still needs the owner's Cloudflare credentials and a decision to switch on. `docs/SITE.md` and the known gaps are updated.

### Next Up
- Decide whether to publish the site; then link it from the README and the release.

---

## Entry #038 — Deploy the App to Cloudflare (#87)
**Slice(s):** Post-S35 (deployment) | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **The app is live** on Cloudflare Workers at `https://superboard.tomtarpeydev.workers.dev`, deployed with Wrangler from the repository: a new D1 database `superboard-db` (WEUR) with all four migrations applied remotely, the SQLite-backed `BoardRoom` Durable Object, static assets, and two Worker secrets. The auth secret is a freshly generated 32-byte random value piped straight into `wrangler secret put` and never printed or written to disk; `BETTER_AUTH_URL` is the live address. The real D1 id now replaces the placeholder in `wrangler.jsonc` (it is an identifier, not a credential).
- **`pnpm run deploy`** (`scripts/deploy/deploy.mjs`): builds, then deploys. R2 needs a payment method to enable, even on the free tier, and a deploy that binds a missing bucket fails, so the script checks the account and **drops the R2 binding from the built config when the bucket does not exist**. The binding stays in `wrangler.jsonc`, so local dev, the screenshot tool and the smoke tests keep their simulated bucket. If a bucket is created later, the next deploy picks it up with no config change. (`pnpm deploy` without `run` is a different, built-in pnpm command.)
- **`docs/DEPLOYMENT.md`:** what exists on the account, first-time setup, how to ship a change, rollback, and what the smoke tests leave behind. README, architecture, testing and known-gaps pages updated, and the deployment page added to the site's Engineering section.

### Verification on the live deployment
- `/api/health` reports D1 connected; unauthenticated API calls get 401; SPA routes fall back to the app.
- A real-browser sign-up through the UI created an account and a personal workspace with no console errors.
- **`pnpm smoke:realtime`: all 22 checks pass against real Cloudflare**, the first time the Durable Object, WebSockets and the member-removal `kick` have run anywhere but local `wrangler dev`.
- The smoke runs and browser check created throwaway `@example.com` accounts. The database was brand new (checked: every user was `@example.com`), so all of it was removed afterwards and the database is empty.

### Bugs Found & Fixed
- Found while automating the live sign-up: the auth form's labels are not associated with its inputs, which is an accessibility bug that the axe audit missed because `AuthScreen` was not audited. Filed as #88 (its own ticket and PR).

### Key Decisions & Trade-offs
- **Zero payment method.** Everything deployed is on free tiers and needs no card. File attachments are the one feature lost, and are off until a storage backend that needs no card exists. Their endpoints answer 503 by design rather than failing.
- Deploys stay manual. There is no CI deployment of the app: D1 migrations are applied by hand before the deploy that needs them, because a deploy that races a migration can break a live app.
- The deployment is public and **email verification is still not enforced** (RISK-07): anyone can create an account. It is listed in the known gaps and the README.

### Next Up
- #88 (auth labels), then file storage without R2.

---

## Entry #039 — Fix: Auth Form Labels (#88)
**Slice(s):** Post-S35 (fix) | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- The sign-in and create-account fields are now properly labelled: `htmlFor` on each label, a unique `useId`-based `id` on each input. Clicking a label focuses its field, and screen readers and voice control get a real name.
- `AuthScreen.test.tsx` (6 tests): every field is reachable through `getByLabelText` in both modes, clicking label text moves focus, the form can be filled and submitted using only labels, ids are unique, and axe passes. Five of the six fail without the fix (mutation-checked); the sixth, axe, passes either way, which is the point of the next item.
- The shared accessibility helper (`a11yViolations`) now also fails any form control whose only name is a placeholder, with its own tests. Every component already in the axe audit passes it, so the auth screen was the only offender.

### Bugs Found & Fixed
- **BUG-021:** the labels were detached from their inputs. It was found while driving the live deployment's sign-up form with `getByLabel`, not by the existing audit: `AuthScreen` was not audited, and axe treats a placeholder as an accessible name, so it would have passed anyway.

### Key Decisions & Trade-offs
- Tightening the shared helper rather than only auditing one more component means a future placeholder-only field fails in whichever component test renders it.
- Controls hidden with the `hidden` attribute (the attachment file input, which is opened by a button) are exempt.

### Next Up
- File storage without R2, so attachments work on the card-free deployment.

---

## Entry #040 — Configurable Attachment Storage: D1 by Default, R2 Optional (#91)
**Slice(s):** Post-S35 (feature) | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **Attachment files can now live in D1.** Cloudflare needs a payment method to enable R2 even on its free tier, which left the card-free deployment without attachments. File bytes now go through an `AttachmentStore` interface with two backends: **D1** (chunked BLOBs in a new `attachment_blobs` table, 1,000,000-byte chunks to stay under D1's ~2 MB row limit, written in one batch so a file is stored completely or not at all, streamed back chunk by chunk and erroring rather than truncating if a chunk is missing) and **R2** (the existing behaviour, unchanged). Design and alternatives are in **ADR-0006**; ADR-0005 now points to it.
- **A deploy-time switch.** `ATTACHMENT_STORAGE` (`d1` default, `r2`) chooses the backend for new uploads. `pnpm run deploy` deploys with D1; `pnpm run deploy -- --storage r2` uses R2 and **refuses to deploy unless the bucket exists**. Anything else falls back to D1. The R2 binding stays in `wrangler.jsonc` so local development, the screenshot tool and the smoke tests keep a simulated bucket; a D1 deploy leaves it out of the built config. Locally, `ATTACHMENT_STORAGE` in `.dev.vars` or `wrangler dev --var` picks the backend.
- **Switching never strands files.** Each attachment row records its backend (`attachments.storage`, migration `0004`, existing rows default to `r2`). Downloads, deletes and the purge on task, list and board deletion use the file's own backend; a file whose backend is unavailable answers 503, and the purge logs and carries on.
- **Limits.** D1 files are capped at 5 MiB (lowerable with `ATTACHMENT_MAX_BYTES`, never above the global 10 MB); the cap is enforced from `Content-Length` before buffering and again on the real size, with the limit in the error message.
- **Live.** Migration `0004` applied to the real database and the app redeployed with D1 storage.

### Verification
- **Tests (both backends):** the whole attachment API suite now runs once per backend (D1 and R2), plus new ones: a multi-chunk round trip byte for byte, the cap (exactly at the cap accepted, one byte over refused), `ATTACHMENT_MAX_BYTES`, working with no R2 bucket bound at all, an unknown setting falling back to D1, R2 selected without a bucket answering 503, switching backends in both directions, and purging files from each backend when the other is gone. 15 store unit tests cover chunk boundaries (1 byte, a chunk minus one, exactly a chunk, a chunk plus one, two chunks, and more), atomic writes, missing-chunk truncation, bulk deletes past one statement's parameter limit, swallowed purge failures and the shapes D1 can return a BLOB in. Deploy tests cover argument parsing and the R2-needs-a-bucket rule. **Mutation-checked:** not recording the backend on upload fails 9 tests; purging with the wrong backend fails 3.
- **Real runtime:** `pnpm smoke:attachments` (now with a 2.5 MB multi-chunk round trip) passes 13/13 under local workerd on **both** backends, and 13/13 against the **live Cloudflare deployment on D1**. The screenshot tool's attachments capture, which drives real Chrome through upload, preview and download, is unchanged on the D1 backend.
- **Measured on the free plan:** a 5 MiB file uploads in about 1.7 s and downloads in about 1.1 s, byte for byte, with no CPU-limit errors, which is why 5 MiB became the default cap. The throwaway accounts from these checks were removed; the live database is empty (and the purge on deleting a task had already removed every chunk).

### Bugs Found & Fixed
- None in shipped code. In the tests: comparing megabyte arrays with `toEqual` made one test take 10 seconds (Vitest walks typed arrays element by element); a direct byte comparison runs in milliseconds.

### Process notes
- The delivery board's **Delivery** view is filtered to `type:slice`, so tickets labelled `type:bug` or `enhancement` (#86 to #91) are on the project but hidden from that view. It is a view filter the API cannot change; it needs a one-click edit in the board UI (for example `-label:"type:epic"`).

### Key Decisions & Trade-offs
- D1 as the default trades a lower cap (5 MiB) and the database's free quota (500 MB, daily row writes) for needing nothing but the app's own database. R2 remains one flag away for larger files.
- No foreign key from file chunks to attachments: both backends are purged by the same collect-keys-then-purge path, so there is one behaviour to reason about and test, at the cost of a possible orphan if a purge fails (RISK-10).
- No automatic migration between backends. Changing the setting only affects new uploads.
- The client still pre-checks against 10 MB, so a 6 MB file on D1 is refused by the server rather than before upload.

### Next Up
- Real R2 is still unexercised; a client that learns the server's cap; decide whether to publish a fresh build of the docs site.

---

## Entry #041 — Docs Site Links, Custom Domains and a Redeploy (#93)
**Slice(s):** Post-S35 (site) | **Wave:** Wave 4 | **Status:** Completed

### What Was Built
- **The docs site links to the live app and the repository.** Every page has an "Open app" button and a "GitHub" link in the header and the live app, GitHub repository and Releases links in the footer; the home page leads with "Open the live app" and offers "Source on GitHub". All addresses live in one file, `site/data/links.json`, and external links carry `rel="noopener noreferrer"` with the arrow glyph hidden from screen readers. The header was tightened ("Bugs" instead of "Bugs & Mitigations" in the nav, slimmer padding) so the extra buttons fit on one row, and `pnpm site:audit` now fails if the header wraps at desktop widths.
- **Vortexwave addresses.** The app is at **https://superboard.vortixwave.com** and the docs site at **https://superboard-devlog.vortixwave.com**; the README, deployment, site and known-gaps docs and the site's links all use them. The devlog domain is served by the existing `superboard-site` Worker, so no new Worker was needed.
- The docs site was **redeployed** with the latest content (deployment page, ADR-0006, current devlog and counts).

### Found while doing it
- **The auth base URL must match the domain.** Sign-up on the new app domain returned 403 (`INVALID_ORIGIN`) because `BETTER_AUTH_URL` was still the `workers.dev` address. Updating the secret fixed it (after a few seconds of propagation), after which the real-time and attachments smoke tests pass on the real domain. The old `workers.dev` address still serves the app but can no longer sign anyone in. This is now written down in `docs/DEPLOYMENT.md`; the domains themselves were attached in the Cloudflare dashboard and are not in `wrangler.jsonc`.
- The throwaway accounts from these checks were removed from the live database.

### Tests Added
- `external-links.test.mjs`: the addresses file is well formed; every page has the header and footer links with safe `rel`; the home page leads with the live app; no stray third-party links in the page chrome; and the layout renders no links, rather than empty ones, when no addresses are supplied. The no-issue-links build test was narrowed to issue and board links, since the repository link is now deliberate.

### Next Up
- Real R2 is still unexercised; email verification is still off.

---

## Entry #042 — Plan Epic E11: Roles, Admin Dashboard & Access Control (#95)
**Slice(s):** Planning | **Wave:** Wave 5 | **Status:** Completed

### What Was Planned
- The owner asked for platform roles (an admin and a normal user), an admin dashboard with user management, a normal-user dashboard, and a switch to turn public sign-ups on and off from that dashboard. Four decisions were settled with the owner before planning:
  - **First admin:** promoted by a command (`pnpm admin:promote <email>`), not by an environment variable or by being first to sign up, so there is no code path that grants admin automatically.
  - **User management:** create, edit, disable (blocks sign-in, keeps data) and delete (with an impact preview), plus password reset, with protection against removing the last admin.
  - **Sign-ups off:** the public sign-up is closed, but someone with a valid pending workspace invite for their email, or an account an admin created, can still get in.
  - **Normal users:** keep the existing workspace dashboard and My Tasks, and gain an Account page (profile, password, workspaces, sessions).
- **Epic E11** in a new **Wave 5 — Roles & Admin**, six slices, created on the board with the same tooling as E9 and E10: S36 platform roles and the promote command, S37 app settings and the sign-up gate, S38 the admin user-management API, S39 the admin dashboard UI, S40 the account page, S41 hardening, a real-runtime smoke test, docs and a v0.2.0 release.

### What Was Built
- `slices.json` and the bootstrap labels extended; the milestone, epic (#96), six slice issues (#97 to #102) and sub-issue links created; the board snapshot refreshed (52 plan items).
- A sixth wave exposed places that hard-coded "five": the plan page's lead sentence and a few test assertions now derive the count from the plan, and the release notes count the waves a release actually spans.

### Key Decisions & Trade-offs
- The platform role is a new concept, deliberately named apart from the existing per-workspace `admin`/`member` roles; S36 records in an ADR whether to build on Better Auth's admin plugin or on our own routes.
- Admin-created users get an initial password the admin hands over: the app sends no email, so there is no invitation or reset-by-email flow.

### Next Up
- **S36 — Platform Roles & Admin Bootstrap (#97)**.

---

## Entry #043 — S36: Platform Roles & Admin Bootstrap (#97)
**Slice(s):** `S36` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **A platform role.** `users.role` (`user` default, `admin`) and `users.disabled`, added by migration `0005`. They are deliberately separate from the per-workspace admin/member roles; the naming, the code and the docs keep the two apart. The signed-in user (`/api/me` and the client session) carries the role, and admins see an "Admin" badge in the header.
- **`requireSiteAdmin`**, the one guard for admin routes: 401 when signed out, 403 to a signed-in non-admin. It is meant to be mounted on a whole `/api/admin/*` group (S38), so a new route cannot be left unguarded.
- **Disabled users.** A disabled user cannot start a session: the check runs after the password is verified, so a wrong password still gets the generic error and the disabled state is not revealed to someone without the credentials. An existing session stops working on the next request and is deleted, so re-enabling the account does not resurrect it.
- **`pnpm admin:promote <email>`** (`--remote` for the live database, `--demote`, `--dry-run`, `--persist-to DIR` for a local database): the only way to make the first admin, as chosen by the owner. It validates the email with a strict pattern that excludes every character SQL injection needs, refuses an unknown account, is idempotent, verifies the change, and runs Wrangler's entry point with Node directly (no shell) so the SQL is one argument.
- **ADR-0007** records building on our own routes instead of Better Auth's admin plugin; `docs/DEPLOYMENT.md` documents promoting an admin and applying the migration before deploying; the architecture page distinguishes the two role systems; two risks added to the register (RISK-12, RISK-13).

### Tests Added (21)
- **Worker (10):** new accounts are normal users; **a sign-up cannot set its own role or flags, and a signed-in user cannot promote themselves through the profile-update endpoint**; promotion and demotion take effect on an existing session; an unknown role value in the database is treated as a normal user; the guard gives 401, 403 and 200 and leaves other routes alone; a workspace admin is not a platform admin; disabled users lose their session at once and cannot sign in (clear message for the right password, generic error for a wrong one, no session created either way); re-enabling works and other users are unaffected.
- **Mutation-checked:** removing `input: false` fails the two escalation tests; removing the 403 fails three guard tests; removing the sign-in check fails the disabled-sign-in test.
- **Promote command (10):** argument parsing and validation, every injection attempt I could think of (quotes, semicolons, comments, whitespace, backslashes) refused at parsing and again when building SQL, only known roles accepted, dry run, usage exit code. Also run for real against a local database: promote, idempotent re-run, demote, unknown email refused.
- **Client (2):** `isPlatformAdmin` is true only for the exact role "admin".

### Bugs Found & Fixed
- Found by running the command for real: on Windows, spawning `corepack` without a shell fails silently and the error handler crashed on the missing output. The command now runs Wrangler through Node and reports spawn errors.
- A test of mine asserted no sessions after a refused sign-in, forgetting the one created at sign-up; it now compares before and after.

### Key Decisions & Trade-offs
- The role is read from the database on every authenticated request, so demotion and disabling are immediate, at the cost of one extra column on the session lookup that already happens.
- The migration is **not applied to the live database yet**: it must be applied before the code that reads it is deployed. That, and promoting the owner, are in S41.

### Next Up
- **S37 — App Settings & Sign-Up Gate (#98)**.

---

## Entry #044 — S37: App Settings & Sign-Up Gate (#98)
**Slice(s):** `S37` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **App settings.** An `app_settings` table (migration `0006`) and a settings service that is the only reader and writer. Every value is validated, and a missing row, corrupt JSON or a value of the wrong type falls back to that setting's default, so a bad row can never break sign-in. Settings are defined once, in `src/shared/validators/settings.ts`, shared by server and client. One setting so far, `signupEnabled` (default on), with who changed it and when.
- **Routes.** Public `GET /api/config` returns only `{ signupEnabled }`, uncached. Admin `GET` and `PATCH /api/admin/settings` read and change settings; an unknown key, an empty change or a wrong type is a 400, not a silent no-op. The whole `/api/admin` group is mounted behind `requireSiteAdmin` before any route is declared, so routes added later are admin-only by construction.
- **The gate.** A Better Auth `before` hook on sign-up: when sign-ups are closed it refuses everyone except an email with a valid workspace invitation (not accepted, not expired, matched case-insensitively and exactly), with a clear message and the code `SIGNUP_CLOSED`, before anything is written. Existing accounts are untouched, and accounts an admin creates later do not pass through sign-up at all.
- **The sign-in screen** reacts: with sign-ups closed the Create Account tab is hidden and a note explains; "I have an invitation" opens the sign-up form with a note that only the invited email will work; if the admin closes sign-ups while the form is open it returns to sign-in; and a `SIGNUP_CLOSED` refusal shows the server's message and re-checks the setting. While the setting is loading or unavailable the screen assumes open, because the server is the real gate.

### Tests Added (20)
- **Worker (14):** the public config (default, header, reflects a change at once); the admin settings (401, 403, a refused change changes nothing, read and change with who and when, unknown or malformed changes rejected, updates in place); the gate (open, closed stranger refused with no account created, invited email allowed case-insensitively, different or look-alike email refused, **a longer invited address does not admit its prefix**, expired and accepted invitations refused, existing users unaffected, re-opening restores it); the settings service (defaults and fallbacks, upsert).
- **Mutation-checked, four ways:** disabling the gate fails 4 tests; ignoring invitation expiry fails 1; dropping the admin guard from the group fails 1; matching invitations by prefix fails 1 (this one **was not caught at first**: my look-alike test attacked in the wrong direction, so a test was added for the real case).
- **Client (6 new):** unknown configuration counts as open; the closed notice and hidden tab; the invitation path and back; leaving the form when the setting flips; the server's message plus a re-check; axe in the closed states.

### Key Decisions & Trade-offs
- **Closing sign-ups does not make the app fully closed.** As chosen by the owner, a valid invitation still admits a new person, and any user who can invite can send one. This is recorded as RISK-14 and in the known gaps, with a stricter mode named as the next step if wanted.
- The public config endpoint is deliberately tiny and uncached so nothing private can leak through it and a change is seen at once.
- Migration `0006` is not applied to the live database yet (S41).

### Next Up
- **S38 — Admin User Management API (#99)**.

---

## Entry #045 — S38: Admin User Management API (#99)
**Slice(s):** `S38` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **`/api/admin/users`**, all behind the group's `requireSiteAdmin`: a paginated list with search (name or email, case-insensitive, `%` and `_` treated literally), role and status filters and each user's workspace count; create (name, email, role, initial password hashed with Better Auth's own hasher so the person can sign in immediately, with a personal workspace like a sign-up, and **not subject to the sign-up gate**); edit name, email (unique, normalised) and role; disable and enable; reset password; an **impact preview**; and delete.
- **Safety rules, enforced where they cannot be skipped.** You cannot delete, demote or disable yourself. The last enabled administrator can never be removed, and that check is part of the SQL of the change itself (a conditional `UPDATE` or `DELETE`), so two admins acting at the same moment cannot leave the app with none. Delete requires repeating the account's email. Passwords and hashes are never returned, logged or audited, and admin routes select an explicit column list rather than whole user rows.
- **Delete is honest about its cost.** The preview lists the workspaces the user owns (with other members, boards and tasks in each), the workspaces they merely belong to, tasks assigned to them, comments and uploads. Deleting cascades to their workspaces and everything in them; stored files are collected before the rows go and purged afterwards on either storage backend. Disabling and password resets revoke the user's sessions.
- **`/api/admin/audit`**: an append-only log of create, edit (with exactly what changed), disable, enable, password reset, delete (with what was deleted) and settings changes. It stores ids plus email snapshots and has no foreign keys, so the history survives deleting either user. There is no route to edit or delete an entry. Settings changes from S37 are now logged too, and a no-op change writes nothing.
- `personalWorkspaceStatements` shared by sign-up and admin create, so both give a new account the same workspace.

### Tests Added (24)
- **24 API tests** against the real SQL engine: a **route-table test** that every `/api/admin/*` route registered on the app (found automatically, so routes added later are covered) answers 401 to anonymous callers and 403 to normal users; the list (columns, no secrets, search and escaping, filters, paging, limits); create (sign-in works, workspace, audit without the password, bypasses closed sign-ups, duplicates in any case, validation, non-admin); edit (changes recorded exactly, no-op writes nothing, validation, self role change refused, one admin demoting another); disable and enable (sessions revoked by the call itself, sign-in refused and restored, idempotent, self refused); password reset (works, old one retired, signed out everywhere, no password in the audit, a user without a password account gets one); impact and delete (preview counts, email confirmation, self refused, the full cascade, files purged, other people's data untouched, assigned task unassigned); the audit log; and the last-admin guard including the simultaneous-demotion case and the fact that a disabled admin does not count.
- **Mutation-checked, 11 ways, all caught:** self-delete, self-disable and self-role guards; the email confirmation; the last-admin condition; the file purge; session revocation on reset and on disable; the group guard; duplicate emails; LIKE escaping; the delete audit entry. One was **missed at first**: the S36 middleware also deletes a disabled user's sessions on their next request, so a test that made a request before counting could not tell whether the disable itself revoked them; it now counts immediately after the call.

### Bugs Found & Fixed
- Found by the first test run, before merge: Drizzle renders a column interpolated into a raw `sql` template unqualified (`"id"`) in a single-table select, which is **ambiguous inside a correlated subquery over joined tables** and failed the impact query. The outer columns are now spelled out. Worth knowing for the next raw subquery.

### Key Decisions & Trade-offs
- The last-admin guard is in SQL rather than in a check-then-act in the route, accepting slightly unusual queries for correctness under concurrency.
- Self-protection makes the last-admin guard unreachable from the routes (an acting admin is always another admin), so it is tested directly at the library level, including the race it exists for.
- No "transfer workspace ownership" step: deleting an owner deletes the workspace. The preview and the email confirmation are the safeguards (recorded in the known gaps).
- Migration `0007` (the audit log) is not applied to the live database yet (S41).

### Next Up
- **S39 — Admin Dashboard UI (#100)**.

---

## Entry #046 — S39: Admin Dashboard UI (#100)
**Slice(s):** `S39` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **An Administration area** (`?page=admin`, tabs in `?tab=`), with a link in the sidebar shown only to platform admins. Anyone else who opens the address gets an "Administrators only" screen; the real protection stays on the server.
- **Overview:** cards for users, admins, disabled, workspaces, boards, tasks, files (with stored size) and whether public sign-ups are open, from a new `GET /api/admin/overview`.
- **Users:** a table with search as you type (debounced, back to page one), role and status filters, paging, and per-row Edit, Reset password, Disable or Enable, and Delete. **Add user** has a Generate button (browser cryptographic generator, no look-alike characters, no modulo bias) and shows the password once for hand-over with a Copy button, since the app sends no email. You cannot disable or delete yourself (the buttons say why), and your own role is locked in the edit form.
- **Delete** loads the impact preview (the workspaces they own with their boards, tasks and other members who would lose access, memberships, comments, uploaded files and tasks that become unassigned), and stays disabled until the preview has loaded *and* the account's email has been typed.
- **Settings:** the sign-up switch, a real labelled switch with a description, who changed it and when, and a confirmation before closing sign-ups; reopening is immediate. **Audit log:** the append-only log in plain language, paged.
- Shared pieces: a `Modal` with focus trap, Escape and labelling, and admin hooks over one `["admin"]` query key that every mutation invalidates, so lists, counts and the log never disagree. The sign-in screen drops its tab bar when sign-up is closed and only "Sign In" is left.

### Tests Added (58)
- **55 component tests:** every panel and dialog, with their states (loading, empty, error, success), the server's refusals shown to the admin, and **axe on each** (including with a dialog open); the password generator (alphabet, uniqueness, bias rejection); the modal (labelled, Escape, backdrop, Tab trap, focus returns to the opener, ignores an Escape another layer handled); tab routing including an unknown tab cleaned from the URL. 2 Sidebar tests (the link exists only for admins) and 1 server test for the overview.
- **Mutation-checked, 10 ways, all caught:** delete without the typed email; delete before the impact has loaded (**this one survived at first**: the test never typed the email, so the button was disabled for the wrong reason); self-disable; self-delete; closing sign-ups without confirmation; editing your own role; sending unchanged fields; the modal's focus handling; an invalid tab left in the URL; modulo bias in the generator.
- **Real browser (Chrome against a real local Worker with seeded data), driven end to end:** create a user (Generate, hand-over shown, the new user signs in), close sign-ups (confirmation, state, signed-out screen hides Create Account, a stranger's sign-up is refused 403, an invitation path appears), the delete preview and its typed confirmation, Escape closing the dialog, and the audit log; no console errors. As a normal user (grace): no Administration link, the not-authorised screen, no table, and `GET /api/admin/users` and `PATCH /api/admin/settings` both answer 403.

### Bugs Found & Fixed
- Found by looking at the browser: with sign-ups closed the sign-in screen showed a lone, full-width "Sign In" tab. The tab bar is now only shown when there is a choice, with a test.
- Not shipped, caught by the first test run: an inconsistent mock made a "Showing 1-3 of 60" assertion fail; the label is computed from the page size, which is right for real data.

### Key Decisions & Trade-offs
- Hiding the admin link is a convenience; every protection is also (and primarily) enforced by the API, and the real-browser check confirms the API refuses a normal user.
- Component tests mock the data hooks, because the API behaviour is covered by the 25 admin API tests against a real SQL engine; the real-browser pass covers the seam between the two.
- Screenshots for the gallery and tour are taken in S41 with the rest of the epic's captures.

### Next Up
- **S40 — User Account Page (#101)**.

---

## Entry #047 — S40: User Account Page (#101)
**Slice(s):** `S40` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **An Account page for every user** (`?page=account`, opened by clicking your name in the header). **Profile:** display name (saved only when changed, trimmed, validated), email shown read-only with a pointer to the admin, your role in the app (User or Administrator) set apart from your per-workspace roles, and when you joined. **Change password:** current, new and confirm, with every check done before the server is asked (current required, 8 to 128 characters, different from the current one, confirmation matches), a Show passwords toggle, and the server's own reason shown if it refuses (a wrong current password). A change **always signs out every other device**. **My workspaces** with the workspace role. **Where you are signed in:** this device first and labelled, each other session described in plain terms ("Safari on iOS"), with a Sign out button each and "Sign out other devices" (disabled when there are none). **Sign out**, and an **Open Administration** link for admins.
- **No new server routes.** The page uses Better Auth's own endpoints (`update-user`, `change-password`, `list-sessions`, `revoke-session`, `revoke-other-sessions`) through a thin hooks layer that turns an error result into an `Error` with the server's message. `describeUserAgent` turns a User-Agent into a short description, and never throws.

### Tests Added (32)
- **5 integration tests** against the real routes and SQL engine, because the page leans on endpoints we did not write: a user can rename themselves; the profile endpoint cannot change email, role, disabled or verified, and the dedicated change-email route is not enabled; a password change needs the current password, the new one works, the old one stops, and **the other device is signed out**; the session list is only the caller's own, **an attacker cannot revoke a victim's session token**, and "sign out others" keeps the caller signed in; and none of it works signed out.
- **27 component and hook tests** with axe: every field labelled, every validation message (a table of five cases), success and failure of each action, this device sorted first and never given a Sign out button, the admin link only for admins, no session renders nothing, and the user-agent table. Hook tests check that a password change always passes `revokeOtherSessions`, that errors carry the server's message, and that the session list is refreshed after every change.
- **Mutation-checked, 10 ways, all caught:** passwords need not match; same password allowed; short password sent; current device can be signed out; admin link shown to everyone; this device not sorted first; "sign out others" enabled with none; name sent untrimmed; and **other devices not signed out on a password change** (this one **survived at first**, because the component tests mock the hooks; the hook-level test now covers it).
- **Real browser, driven end to end:** open it from the header, a second device appears and is listed, the name saves and the header updates (within about a quarter of a second), a wrong current password is refused with the server's message, a right one changes it, the other device is signed out (401) and can sign in again only with the new password, the Administration link works, and Sign out returns to the sign-in screen.

### Bugs Found & Fixed
- None in shipped code. My first real-browser script failed on label matching and on a button that was correctly disabled because the name was unchanged; both were mistakes in the script, and the second confirmed the Save button's behaviour.

### Key Decisions & Trade-offs
- Reusing Better Auth's endpoints keeps the surface small and the behaviour well understood, at the cost of testing them from our side instead of owning them.
- Email stays read-only: changing it safely needs verification, and the app sends no email (recorded in the known gaps).
- The session list shows the IP address Cloudflare reports; it is the person's own data, shown only to them.

### Next Up
- **S41 — Access-Control Hardening, Real-Runtime Smoke & v0.2.0 (#102)**.

---

## Entry #048 — S41: Access-Control Hardening, Real-Runtime Smoke & v0.2.0 (#102)
**Slice(s):** `S41` | **Wave:** Wave 5 | **Status:** Completed

### What Was Built
- **`pnpm smoke:admin`**: 43 checks against a running Worker, local or deployed, with real Better Auth sessions and real D1. It covers who may reach the admin API (anonymous 401, normal user 403, including changing settings), create, sign-in with the given password, duplicate refusal, the delete preview, disable (session dead at once, sign-in refused with 403), enable, password reset (old session and old password dead, new one works), edit, the public config, **closing sign-ups** (a stranger refused with `SIGNUP_CLOSED`, an invited email still allowed, existing users unaffected), reopening, the self-protections (cannot delete, disable or demote yourself; delete needs the email), delete, and that the audit log recorded every action and never a password. It restores the sign-up setting to what it found and deletes what it created through the admin API. It needs an admin: `--admin email:password`, or `--promote local:<dir>` / `--promote remote` to sign up and promote a throwaway one.
- **The route-table test** (from S38) stays the guard against an unguarded admin route: every `/api/admin/*` route registered on the app is found automatically and must answer 401 to anonymous callers and 403 to normal users.
- **Seven new screenshots** (26 in all): the admin overview, users, the delete-impact dialog, the sign-up switch, the audit log, the closed sign-in screen and the Account page, added to the gallery and the tour. The capture tool gained a **third demo account, a platform admin** (so the everyday demo users do not become admins and grow a badge on every other screenshot) and a **`pinDates` step**: it serves the *real* response, ids and all, with every timestamp pinned to one fixed instant, so an image of a users table or the audit log is the same tomorrow as today.
- **v0.2.0 release data**: `releases.json` now carries each release's highlights and intro (the release notes are generated from them), and an explicit list for bugs found between slices (BUG-020 and BUG-021). The changelog files S35 to S41 under 0.2.0 and the version is bumped.
- **Live.** Migrations `0005` to `0007` applied to the real database **before** the code that reads them was deployed; the app was deployed with D1 attachment storage; and `pnpm smoke:admin --promote remote` passed **43 of 43 against https://superboard.vortixwave.com** (real Cloudflare D1, the custom domain). Every trace of the run was removed afterwards and the database is empty with sign-ups open.

### Bugs Found & Fixed
- Found by comparing screenshots: the Account page made the user's name in the header a button with padding, which shifted the header by a few pixels and would have rewritten 15 unrelated screenshots. A negative margin cancels the padding, so the layout (and every existing image) is unchanged.
- Found by the same comparison: the attachments screenshot uploaded `docs/ARCHITECTURE.md` and displayed its size, so it changed whenever the docs did. It now uploads a fixed fixture, and a test refuses an upload that is one of the docs that grow.

### Key Decisions & Trade-offs
- **Admin pictures use real data with pinned dates**, not mocked lists, so the screens show real ids, real counts and real behaviour; only the clock is fixed. The audit log shot makes its entries by actually flipping the switch twice.
- The smoke test can sign up and promote a throwaway admin for convenience, but a throwaway admin cannot delete itself (the app forbids it), so on a live database that one account has to be removed by hand; the run did that and checked the database was empty before and after.
- Deployment order is recorded in `docs/DEPLOYMENT.md`: migrations first, then code.

### Owner steps (cannot be done for you)
- **Nobody is an administrator yet.** Sign up at https://superboard.vortixwave.com, then run `pnpm admin:promote <your email> --remote` (it needs your Cloudflare login). Then open Administration > Settings and decide whether sign-ups stay open.

### Next Up
- Epic E11 is complete. Open items: real R2 is still unexercised, email verification is still off, and the docs site needs a redeploy to show this epic.
