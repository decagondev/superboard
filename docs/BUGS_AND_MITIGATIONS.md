# Living Bugs, Risks & Mitigations Register

Track both **proactive architectural mitigations** (known Cloudflare/D1/DnD pitfalls) and **active/resolved bugs** discovered during development.

## Severity Rubric

| Level | Definition | Target Action |
| :--- | :--- | :--- |
| **P0 — Critical** | Data loss, auth bypass, production outage | Fix immediately; block all feature work |
| **P1 — High** | Broken core workflow (e.g., drag-and-drop fails to save) | Fix within current slice/session |
| **P2 — Medium** | Non-blocking UX glitch or edge-case error | Schedule in current Wave |
| **P3 — Low** | Cosmetic issue or minor polish | Backlog / Wave polish |

---

## 1. Proactive Risks & Mitigations (Stack-Specific)

| ID | Area | Risk / Pitfall | Mitigation Strategy | Status |
| :--- | :--- | :--- | :--- | :--- |
| **RISK-01** | Cloudflare Workers | Instantiating Drizzle or Better Auth at module scope causes `env.DB` undefined errors or SQLite lock contention in `wrangler dev`. | Always instantiate inside per-request Hono middleware (`src/worker/middleware/db.ts`) and read via `c.get('db')`. | Mitigated in Boilerplate |
| **RISK-02** | Cloudflare D1 | SQLite does not enforce `FOREIGN KEY` constraints unless enabled, or deletes can leave orphaned rows if cascades are missing. | Define `onDelete: 'cascade'` in Drizzle schema and verify cascade behavior in migrations; use `db.batch()` for multi-step writes. | Monitored (S02) |
| **RISK-03** | Drag-and-Drop | Repeatedly inserting cards between the same two items exhausts floating-point midpoint precision (~50 drops). | Detect gap `< MIN_GAP` (`0.001`) in `fractional-index.ts` and trigger atomic `db.batch()` rebalance in `S12`. | Mitigated (S12: atomic `db.batch()` rebalance on both move endpoints + 40-insert regression tests) |
| **RISK-04** | Optimistic UI | Failed `PATCH /api/tasks/:id/move` leaves the UI out of sync with D1. | Snapshot TanStack Query cache in `onMutate`, restore in `onError`, and always invalidate in `onSettled`. | Mitigated (S10: `optimisticTaskOptions` + rollback regression test) |
| **RISK-05** | Hono RPC Types | Splitting routes carelessly breaks `hc<AppType>` type inference (falls back to `any`). | Chain route methods (`.get().post()`) and export `typeof apiRoutes` from `src/worker/index.ts`; verify with `pnpm typecheck` in CI. | Mitigated in Boilerplate |
| **RISK-06** | Auth / Multi-Tenancy | User guesses another workspace's `boardId` or `taskId` (IDOR vulnerability). | Every board/list/task endpoint must verify the authenticated user is a member of the resource's `workspace_id`. | Mitigated (S05 membership guards, S06 admin role guard + regression tests) |
| **RISK-07** | Auth / Invites | Better Auth email verification is not enforced, so someone could sign up with a victim's email and accept an invite addressed to it. | Invite acceptance requires the invitee email to match the session user; tokens are 24-char nanoids with 7-day expiry. Enable email verification before production. | Open (revisit before deploy) |
| **RISK-08** | Data Integrity | `tasks.parent_task_id` has no foreign key, so a missed code path could leave orphaned subtasks or subtasks in a different list than their parent. | API-level invariants (S14): parent must be top-level and in the same list, parent delete cascades in one `db.batch()`, parent move re-points children, subtasks are not movable. Regression tests assert zero orphans. Revisit with a table-rebuild migration if more write paths appear. | Mitigated (S14, API-level) |
| **RISK-09** | Data Integrity / Multi-Tenancy | An assignee could stay attached to tasks after being removed from the workspace, or be assigned from outside it, leaving stale ownership and leaking task context to a non-member's "my tasks" views. | Assignee must be a workspace member on write (`PATCH /api/tasks/:id`); member removal clears that user's assignments in the same `db.batch()`. Regression tests cover both. | Mitigated (S16) |
| **RISK-10** | Storage / Data Integrity | R2 objects are not covered by SQL `ON DELETE CASCADE`, so deleting a task, list or board could leave orphaned files (cost, and stale user data). A failed purge after the rows are gone also orphans objects. | Every task-deleting path (task, list, board) collects attachment keys first and purges them from R2 afterwards; upload compensates a failed DB insert; delete removes the row before the object. Purge is best-effort and logs on failure. Regression test asserts the R2 store empties on each path. Consider a reconciliation sweep later. | Mitigated (S22); sweep open |
| **RISK-11** | Realtime / Multi-Tenancy | A WebSocket authenticates with the session cookie, so a hostile page could open a connection as the victim (cross-site WebSocket hijacking), and removed members could keep receiving events. | Upgrade requires a session and board membership; `Origin` must match the host; rooms are reachable only through the Worker and trust a server-set user header; events carry only scope and ids; member removal sends `kick` to every board room. Covered by API tests and the real-runtime smoke test. | Mitigated (S23) |

---

## 2. Active Bug Log

*(Add newly discovered bugs here and link to their GitHub Issue number.)*

| Bug ID | GitHub Issue | Severity | Area | Summary | Root Cause | Mitigation / Fix | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-001** | #9 (S01) | P1 | TypeScript / Hono RPC | `tsc -b` failed with `Cannot find name 'D1Database'` in `tsconfig.app.json` | `src/client/lib/api.ts` imports `type AppType` from `src/worker/index.ts`, pulling `src/worker/types.ts` into the browser `tsconfig.app.json` compilation which lacked `@cloudflare/workers-types`. | Added `@cloudflare/workers-types` + `@types/node` to `devDependencies` and explicitly imported `import type { D1Database } from "@cloudflare/workers-types"` in `src/worker/types.ts`. | Resolved |
| **BUG-002** | #9 (S01) | P2 | Tooling / pnpm | `pnpm install` errored with `ERR_PNPM_IGNORED_BUILDS` for `esbuild` and `workerd` | pnpm v10+/v12 blocks dependency postinstall build scripts by default and ignores `pnpm` keys in `package.json`. | Configured `onlyBuiltDependencies` and `allowBuilds` in `pnpm-workspace.yaml`. | Resolved |
| **BUG-003** | #17 (S09) | P0 | API / Multi-Tenancy | `POST /api/tasks` let a user create a task in a list belonging to a different board or workspace. | Route authorised `boardId` but never verified that `listId` (or `parentTaskId`) belonged to that board; FK constraints only check existence. | Look up the list/parent scoped to `boardId` before insert and return 404 otherwise. Regression test in `tasks.routes.test.ts`. | Resolved |
| **BUG-004** | #17 (S09) | P0 | API / Multi-Tenancy | `PATCH /api/tasks/:id/move` could move a task into a list on another board or workspace. | `targetListId` was written without checking it belongs to the task's board. | Verify target list is on `existing.boardId` before update; 404 otherwise. Regression test in `tasks.routes.test.ts`. | Resolved |
| **BUG-005** | #18 (S10) | P2 | API / Validation | `PATCH /api/tasks/:id/move` returned 500 when `prevPosition` was greater than `nextPosition`. | `getPositionBetween` throws on inverted bounds and the validator did not check ordering. | Added a Zod refinement on `moveTaskSchema` so inverted or non-finite bounds return 400. Regression test in `tasks.routes.test.ts`. | Resolved |
| **BUG-006** | #25 (S17) | P2 | API / Ordering | Rapid-fire comments could be returned out of order. | `created_at` uses Drizzle `timestamp` mode (whole seconds), so comments posted in the same second tie, and the previous tiebreaker was the random nanoid. | Order by `created_at` then SQLite `rowid` (insertion order). Smoke test posts five comments in one second and asserts exact order (mutation-checked). | Resolved |
| **BUG-007** | #25 (S17), introduced in #24 (S16) | P2 | Tests / Flakiness | The S16 "member removal unassigns tasks" regression test failed roughly 1 run in 3 (and had slipped through the S16 gate and CI). | Test bug, not a product bug: after the guest joined the admin's workspace, `workspaces[0]` for the guest could be either workspace (list order ties at one-second `created_at` resolution), so the "other workspace" board was sometimes created in the admin's workspace and was legitimately cleared. | Select the guest's personal workspace explicitly (`id !== adminWorkspaceId`). Verified with 15 consecutive runs plus repeated full-suite runs. Rule: never index into multi-workspace lists in tests. | Resolved |
| **BUG-008** | #29 (S21) | P2 | Tests / D1 adapter fidelity | A join selecting `tasks.title` and `lists.title` returned the list title for both in tests. | Test-harness only: the in-memory D1 adapter's `raw()` rebuilt positional rows from `Object.keys` of object rows, collapsing duplicate column names. Real D1 `raw()` is positional and was unaffected. | Adapter now uses `node:sqlite` `setReturnArrays` + `columns()` (fallback kept), with a dedicated regression test (`d1-mock.test.ts`). Rule: the test adapter must mirror D1's positional `raw()` semantics. | Resolved |
| **BUG-009** | #31 (S23) | P2 | Realtime / Lifecycle | After a workspace member was removed, their WebSocket was closed by the room but the client stayed in `CLOSING` and never reported a close, so its UI could keep showing "Live". | Server-initiated close did not complete the client-side handshake under local `wrangler dev` with both Node WebSocket clients (undici and `ws`); the runtime did invoke `webSocketClose`. Found only by running against real workerd, not by unit tests with fakes. | The room first sends an explicit `kick` event to the removed user's sockets, then closes (4403); the client stops permanently on receiving `kick` without waiting for `onclose`. Covered by room and connection unit tests and by `pnpm smoke:realtime`. Re-confirm in a real browser. | Resolved (browser check pending) |
| **BUG-010** | #32 (S24) | P1 | Accessibility | Kanban cards (and calendar chips) were `role="button"` containers holding a checkbox, title button and delete button, so assistive tech treated the inner controls as inert (axe `nested-interactive`). | dnd-kit's `attributes` (role, tabIndex, aria-*) and key listeners were spread on the whole card. | Dedicated labelled `DragHandle` carries the dnd-kit attributes and keyboard listener; the card container only gets the pointer listener. Audited with axe on the real sortable card, column and chip. Needs a real-browser re-check of pointer and keyboard drags. | Resolved (browser check pending) |
| **BUG-011** | #32 (S24) | P1 | Accessibility | List view rows had `role="row"` with no `table` ancestor (axe `aria-required-parent`, critical). | Rows and section headers were plain divs/sections without table semantics. | `table` > `rowgroup` (per section) > `row` > `cell` structure; covered by the axe audit. | Resolved |
| **BUG-012** | #32 (S24) | P3 | Accessibility | Task drawer used `role="dialog"` on an `<aside>` (axe `aria-allowed-role`). | Element/role mismatch. | Changed to a `<div role="dialog">`; covered by the drawer axe test. | Resolved |
| **BUG-013** | #62 (S26) | P2 | API / Ordering | Workspace members (and boards, workspaces, pending invites, attachments) could come back in a different order between requests, e.g. Grace before Ada. | These lists sorted by a timestamp with one-second resolution and had no tiebreaker, so rows created in the same second tied and came back in arbitrary order (attachments fell back to a random id). Same class as BUG-006 and BUG-007. | All five lists fall back to insertion order via `rowid`. `ordering.test.ts` covers each (the invites and attachments tests fail without the fix; the others only differ in the real runtime). Repeated screenshot runs went from varying to byte-identical. | Resolved |
| **BUG-014** | #63 (S27) | P2 | UI / Layout | On a board the whole page became wider than the window: the filter bar and view switcher were cut off at the right edge and a horizontal page scrollbar appeared. | The main column is a flex child without `min-width: 0`, so it grew to fit the board's content and the board's own `overflow-x: auto` could never engage. | Added `min-w-0` to the main element so the board scrolls inside its container. Verified in the board screenshots; not unit-testable without a layout engine. | Resolved |
| **BUG-015** | #63 (S27) | P3 | UI / Copy | The task drawer header read "IN IN PROGRESS". | An "in" prefix was rendered before the list name and the whole line is upper-cased. | Header is now "List · <name>". Regression test in `TaskDrawer.test.tsx`. | Resolved |

---

## 3. Incident / Bug Post-Mortem Template

```markdown
### BUG-XXX — Short Title (#IssueNumber)
- **Date Discovered:** YYYY-MM-DD | **Resolved:** YYYY-MM-DD | **Severity:** PX
- **Symptom:** What the user or logs showed.
- **Root Cause:** Why it actually happened.
- **Fix:** PR link and summary of the code change.
- **Regression Prevention:** Test or guardrail added so it cannot recur.
```
