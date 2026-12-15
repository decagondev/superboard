# ADR-0005: R2 Attachments with Server-Side Validation

- **Status:** Accepted; the storage backend is now configurable, see ADR-0006
- **Date:** 2026-12-14 (recorded retroactively in S33; the decision was made and built in S22)

## Context
Tasks need file attachments. Uploaded files are untrusted input that will be served back to other users, and file storage sits outside the database's transactions and cascades.

## Decision
- Store bytes in **R2** and metadata in D1. Upload **through the Worker** (not pre-signed direct-to-R2 URLs) so size, type and content checks are exact.
- Validate with one shared validator on client and server: 10 MB per file, 20 files per task, a type allowlist (no SVG or HTML), and **magic-byte verification** for images and PDFs so a renamed file cannot pass.
- Store under an **id-only key** (`attachments/<workspaceId>/<taskId>/<attachmentId>`); the user's file name is only metadata, sanitised to a basename with control characters removed.
- Serve with `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and `Cache-Control: private`; only verified image types render inline, everything else downloads.
- Treat R2 and D1 as two stores to reconcile: a failed R2 write leaves no row, a failed insert deletes the object, and deleting tasks, lists or boards collects keys first and purges R2 afterwards.

## Alternatives considered
- **Pre-signed direct uploads.** Avoids buffering in the Worker, but the Worker could not verify content and the file would exist before the database row.
- **Allow SVG and HTML for previews.** Both can carry script; not worth the risk for a task tracker.

## Consequences
- **Positive:** exact validation, no path or header injection from file names, no orphan rows, and tenant isolation inherited from the same membership guard as every other route.
- **Negative:** uploads are limited by Worker memory (hence 10 MB); no virus scanning; a failed purge after rows are deleted orphans objects (RISK-10, a reconciliation sweep is a possible follow-up); verified against local workerd R2 only, not a real bucket.
