# ADR-0002: Fractional Indexing for Kanban Lists and Tasks

- **Status:** Accepted
- **Date:** 2026-12-14

## Context
Reordering cards or columns in a Kanban board using sequential integers (`1, 2, 3...`) requires updating multiple database rows on every drag-and-drop event, causing write amplification and race conditions.

## Decision
Use floating-point midpoint fractional indexing (`position: REAL`, default step `1024`) with an automatic atomic `db.batch()` rebalance whenever the gap between neighbors drops below `0.001`.

## Consequences
- **Positive:** 99% of drag-and-drop moves require a single `UPDATE` row in D1; client and server share the exact same positioning function in `src/shared/utils/fractional-index.ts`.
- **Negative:** Requires a periodic rebalance safeguard (`S12`) for heavily churned columns.
