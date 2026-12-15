# Engineering Methodology & Workflow

## 1. Vertical Slice Delivery
Every ticket (`S01`–`S24`) is a **Vertical Slice**—a thin, complete cut through the database, Hono API, React UI, and tests that delivers verifiable user value. Never create horizontal-only tickets like "Build all DB tables" or "Build all UI forms" outside of Wave 0 foundation.

## 2. Wave-Based Iteration
- Work flows one **Wave** at a time (Wave 0 → Wave 1 → Wave 2 → Wave 3).
- A Wave is only complete when every slice in that Wave is merged to `main`, deployed to Cloudflare, and verified end-to-end.
- Limit Work-In-Progress (WIP) to **1–2 active slices** at a time on the Kanban board.

## 3. Branching & Commit Convention
- **Trunk-Based Development:** `main` is always deployable.
- **Branch naming:** `slice/s07-board-crud`, `fix/bug-004-drag-rollback`, `chore/ci-setup`.
- **Conventional Commits:**
  - `feat(boards): add board creation and favorites (#7)`
  - `fix(dnd): rollback optimistic task move on 500 error`
  - `docs(devlog): log Wave 1 completion`
  - `refactor(db): extract task move query helper`

## 4. Definition of Ready (DoR)
Before moving a Slice from **Backlog** to **Ready**:
- [ ] Linked to a parent Epic and Wave Milestone.
- [ ] Clear User Story and testable Acceptance Criteria.
- [ ] Dependencies on earlier slices are resolved.
- [ ] Size estimate (`S` < 0.5 day, `M` 0.5–1.5 days, `L` 2–3 days). If larger than `L`, split the slice.

## 5. Definition of Done (DoD)
Before moving a Slice to **Done**:
- [ ] Code merged to `main` via PR with green CI (`typecheck`, `test`, `build`).
- [ ] D1 migration generated and tested locally (`pnpm db:migrate:local`).
- [ ] Unit/integration tests cover business logic (especially validators, permissions, positioning).
- [ ] `docs/DEVLOG.md` updated with a brief entry if architecture or trade-offs changed.
- [ ] Any discovered edge cases or bugs logged in `docs/BUGS_AND_MITIGATIONS.md`.

## 6. Testing Layers
Unit tests, API and integration tests against a real SQL engine, component tests, axe accessibility tests, smoke tests against the real Workers runtime, and real-browser checks (screenshots and the site audit). One command, `pnpm eval:gate`, runs typecheck, the full suite and a production build; CI repeats it on every pull request. Each layer and the bugs it has caught are described in [TESTING.md](TESTING.md).

Before closing a slice that changes UI, look at it in a real browser; several bugs (BUG-014 to BUG-017) were only visible there.
