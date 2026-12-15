# ADR-0006: Configurable Attachment Storage (D1 by Default, R2 Optional)

- **Status:** Accepted (amends ADR-0005)
- **Date:** 2026-12-15

## Context
ADR-0005 stored attachment bytes in R2. Cloudflare requires a payment method on file to enable R2, even for its free tier, which broke the goal of a deployment that needs no card: the first live deployment ran with attachments off (503). D1, which the app already needs, can hold file bytes as BLOBs.

## Decision
- Attachment bytes go through a small **`AttachmentStore` interface** (`put`, `get`, `delete`, `deleteMany`, a per-backend `maxBytes`) with two implementations, **D1** and **R2**.
- **`ATTACHMENT_STORAGE` (`d1` | `r2`) selects the backend for new uploads; the default, and the fallback for any other value, is `d1`.** It is a Worker variable set at deploy time: `pnpm run deploy` (D1) or `pnpm run deploy -- --storage r2`. R2 selected without a bucket answers 503; the deploy command refuses `--storage r2` unless the bucket exists, and leaves the R2 binding out of a D1 deployment so a deploy never needs R2. The R2 binding stays in `wrangler.jsonc` so local development, the screenshot tool and the smoke tests keep a simulated bucket.
- **D1 layout:** a table `attachment_blobs (key, idx, data BLOB)`, one row per 1,000,000-byte chunk (D1 limits a row to about 2 MB), written in one batch (one transaction, so a file is stored completely or not at all) and streamed back chunk by chunk; the stream errors rather than truncating if a chunk is missing. There is deliberately no foreign key: deleting tasks, lists and boards purges file data through the same key-collecting path as R2, so both backends behave alike.
- **Each attachment row records its backend** (`attachments.storage`, default `r2` for rows created before this change). Downloads, deletes and purges use the file's own backend, so switching the setting never strands existing files; a file whose backend is unavailable answers 503 instead of failing opaquely.
- **Limits:** the D1 backend caps files at **5 MiB** (lowerable with `ATTACHMENT_MAX_BYTES`, never above the global 10 MB). R2 keeps 10 MB. The cap is enforced from `Content-Length` before the body is buffered, and again on the real size.
- Everything else from ADR-0005 is unchanged and applies to both backends: the type allowlist, magic-byte checks, id-only keys, hardened download headers, tenant checks and compensation on a failed insert.

## Measured
On the live free-plan Worker, a 5 MiB file uploads in about 1.7 s and downloads in about 1.1 s, byte for byte, with no CPU-limit errors; 1 MiB takes about 0.5 s each way. Locally, the smoke test passes on both backends under the real runtime.

## Alternatives considered
- **R2 only (ADR-0005).** Best for large files, but needs a payment method to enable.
- **Workers KV.** Needs no card either, but one write per day per key is cheap and the free write quota is small (1,000 a day), values are eventually consistent, and it is a third place to purge.
- **Base64 text in D1.** Avoids BLOB handling but costs a third more space and CPU, which matters on a free-plan Worker.

## Consequences
- **Positive:** attachments work on a card-free deployment; no extra service; transactional writes; the same code path and tests cover both backends; R2 stays one flag away.
- **Negative:** files share the database's quota (free D1: 500 MB per database and daily row-write limits), so heavy attachment use will hit limits sooner than R2 would; the 5 MiB cap is lower than R2's 10 MB; large files are read chunk by chunk (about a second for 5 MiB); backups and exports of the database now include file bytes. The client still pre-checks against 10 MB, so a 6 MB file is only refused by the server (with a clear message). Behaviour on real R2 is still unverified.
