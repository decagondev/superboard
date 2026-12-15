# Testing Strategy

Superboard is tested in layers. Each layer exists because a cheaper layer could not see a certain kind of failure, and most layers have at least one real bug on their record. Bug numbers refer to the [bug register](BUGS_AND_MITIGATIONS.md).

Everything below runs under one command, `pnpm eval:gate` (typecheck, the full Vitest suite, a production build), and CI runs the same checks on every pull request. The current counts per area are on the Quality page.

## 1. Unit tests: pure logic

Fractional indexing, Zod validators (including the shared attachment validator), the command-palette ranking, shortcut rules, the real-time protocol parser and the reconnect backoff. They are fast and exact.

**What they caught.** The attachment file-name sanitiser's first draft turned `../../etc/passwd` into `" .. etc passwd"`; its unit test failed before the code was ever used. Fractional indexing has its own regression tests for the precision limit (RISK-03).

## 2. API and integration tests: Hono routes against a real SQL engine

Route handlers are called with `app.request(...)` (the attachment suite runs once per storage backend, D1 and R2) against an in-memory SQLite database exposed through a D1-shaped adapter, with in-memory doubles for R2 and the BoardRoom. They exercise validation, permissions, cascades and the real Drizzle queries.

**What they caught.**
- **BUG-003 and BUG-004 (P0):** creating or moving a task into a list on another board or workspace was accepted, because only the board was authorised, not the list. Tenant-isolation regression tests now cover every resource type.
- **BUG-005:** a move with inverted position bounds returned 500.
- **BUG-006 and BUG-013:** lists sorted by a one-second timestamp came back in arbitrary order when rows tied. The fix is an insertion-order tiebreaker; some of the ordering tests are mutation-checked and some honestly are not, because Node's SQLite happens to return ties in insertion order (see the devlog entry for S26).

**Their limit.** They use fakes, so they cannot see the real Workers runtime. That produced BUG-008: a bug in the test adapter itself (it collapsed duplicate column names that real D1 keeps apart). The adapter now has its own regression test.

## 3. Component and DOM tests: jsdom and Testing Library

Opt-in per file. They cover the command palette's keyboard and ARIA behaviour, focus trapping and restoration in the task drawer, the error boundary, toasts and the optimistic-update rollback.

**Their limit.** jsdom has no layout engine: drag-and-drop collision detection and anything about pixels cannot be tested here.

## 4. Accessibility tests: axe-core

axe runs over the real components (cards, columns, list view, calendar, drawer, palette, attachments, comments) inside the providers they need.

**What they caught.** BUG-010 (P1): kanban cards were `role="button"` containers holding other buttons, so screen readers treated the inner controls as inert. BUG-011 (P1): list rows with no table parent. BUG-012: an invalid dialog role.

**A blind spot, and its fix.** axe accepts a placeholder as a field's name, so BUG-021 (auth form labels not attached to their inputs) passed every axe check. The shared helper now also rejects any form control named only by a placeholder, and the auth screen is audited.

**Their limit.** Colour contrast needs rendering, so it is switched off in jsdom. The generated project site is audited for contrast in real Chrome (`pnpm site:audit`); the app itself has not had a contrast audit.

## 5. Smoke tests: the real runtime

`pnpm smoke:realtime` (22 checks), `pnpm smoke:attachments` (13 checks) and `pnpm smoke:admin` (43 checks: roles, the admin API, the sign-up gate and the protections) drive a live local `wrangler dev`: real workerd, a real Durable Object, local R2, real Better Auth sessions and real WebSockets. The real-time script has also been run against the live Cloudflare deployment, where all 22 checks pass (including the member-removal `kick`), and the attachments script runs against whichever storage backend the Worker is configured with: both locally, D1 on the live deployment.

**What they caught.** BUG-009 was found only here: after a member was removed, the room closed their socket but the client never saw a close. The unit tests, which used fakes, could not have shown it. The first run also exposed a stale build output being served after a config change.

## 6. Real-browser checks: screenshots and the site audit

The screenshot tool drives the production build in Chrome with a fixed demo workspace and a frozen clock, and it doubles as a check of what a user actually sees.

**What it caught.** BUG-014 (the whole page grew wider than the window because a flex child lacked `min-width: 0`), BUG-015 (a drawer header that read "IN IN PROGRESS"), BUG-016 (the view switcher clipped on phone widths) and the ordering flake behind BUG-013 (screenshots differed between identical runs). The site audit caught BUG-017 (Escape in the search box). None of these are visible to jsdom.

## 7. Test the tests

- A new regression test is made to fail first, by reverting the fix, where that is possible. The devlog records where it was not.
- Tests index into lists by position only when the order is guaranteed (BUG-007 was a flaky test that assumed an order).
- A suspicious assertion that cannot fail (`expect(x).toBe(x)`) was found by a mutation check and replaced with a real one.

## What is not covered

See [Known gaps](KNOWN_GAPS.md): keyboard drag-and-drop end to end, the app's colour contrast, and real R2 (the live deployment uses D1 storage, since enabling R2 needs a card).
