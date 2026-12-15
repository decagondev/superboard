# Deploying Superboard to Cloudflare

The application is one Worker (`superboard`): the React app as static assets, the Hono API, a D1 database (which also stores attachment files by default) and the `BoardRoom` Durable Object, with an optional R2 bucket for attachments. This page records what exists on the Cloudflare account and how to repeat or change it. (The docs site is a separate Worker, `superboard-site`, see `docs/SITE.md`.)

## Current state

| Piece | State |
| :-- | :-- |
| Worker `superboard` | Deployed at **https://superboard.vortixwave.com** (a custom domain attached in the Cloudflare dashboard; the original `superboard.tomtarpeydev.workers.dev` address still serves the app but can no longer sign anyone in, see below) |
| Worker `superboard-site` | The docs site, at **https://superboard-devlog.vortixwave.com** (custom domain). See `docs/SITE.md` |
| D1 `superboard-db` (id in `wrangler.jsonc`, region WEUR) | Created; all migrations applied |
| Durable Object `BoardRoom` (SQLite-backed, migration `v1`) | Created by the first deploy |
| Attachment storage | `ATTACHMENT_STORAGE=d1`: files are stored in the database (5 MiB per file). Migration `0004` applied |
| Secrets `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Set with `wrangler secret put` (values are not in the repository) |
| R2 bucket `superboard-attachments` | Not created: optional, and R2 needs a payment method to enable |

Verified on the live deployment: `/api/health` reports D1 connected, sign-up and session work in a real browser, `pnpm smoke:realtime` passes all 22 checks against it (real Durable Object and WebSockets, including the member-removal `kick`), and `pnpm smoke:attachments` passes all 13 (uploads, a 2.5 MB multi-chunk round trip, validation, tenant checks, cleanup). A 5 MiB file, the cap, uploads in about 1.7 s and downloads in about 1.1 s on the free plan.

## First-time setup (what was done)

```bash
wrangler login                                       # once
wrangler d1 create superboard-db                     # copy the id into wrangler.jsonc
wrangler d1 migrations apply superboard-db --remote  # or: pnpm db:migrate:remote
pnpm run deploy                                      # build + wrangler deploy; the first deploy creates the Worker and the Durable Object
# secrets (generate a strong random value; never commit it)
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | wrangler secret put BETTER_AUTH_SECRET
printf 'https://<your-worker-address>' | wrangler secret put BETTER_AUTH_URL
```

`BETTER_AUTH_URL` must be the address people use in the browser (here the custom domain, `https://superboard.vortixwave.com`); a sign-in from any other address is rejected with `INVALID_ORIGIN`, which is why the `workers.dev` address no longer signs anyone in. After changing a custom domain, update it with `wrangler secret put BETTER_AUTH_URL` (it can take a few seconds to take effect); Better Auth uses it as its base and trusted origin, and the WebSocket route checks `Origin` against the request host.

## Where attachment files are stored

Attachment storage is a **deploy-time switch**, `ATTACHMENT_STORAGE`, with two backends (design and trade-offs in [ADR-0006](adr/0006-configurable-attachment-storage.md)):

| Option | `d1` (default) | `r2` |
| :-- | :-- | :-- |
| Needs | nothing extra | R2 enabled on the account, which **requires a payment method**, and the bucket |
| Where bytes live | chunked BLOBs in the app's D1 database | an R2 bucket |
| Largest file | 5 MiB (`ATTACHMENT_MAX_BYTES` can lower it) | 10 MB |
| Deploy | `pnpm run deploy` | `pnpm run deploy -- --storage r2` |

`pnpm run deploy` sets the variable on the built config and wires the R2 binding to match: D1 leaves the binding out (so a deploy never needs R2); `--storage r2` keeps it and **refuses to deploy unless the bucket exists** (`wrangler r2 bucket create superboard-attachments`, after enabling R2 in the dashboard). The binding stays in `wrangler.jsonc` so local development uses a simulated bucket.

**Switching is safe.** Every attachment records which backend holds its bytes, so after a switch old files are still served and deleted from where they live, and new uploads go to the new backend. A file whose backend is no longer available answers 503. Nothing is migrated between backends automatically.

Locally, `ATTACHMENT_STORAGE` in `.dev.vars` (or `wrangler dev --var ATTACHMENT_STORAGE:r2`) chooses the backend, and `pnpm smoke:attachments` checks whichever one the running Worker uses.

## Admins

The app has a **platform role** (`admin` or `user`, see [ADR-0007](adr/0007-platform-roles.md)) that is separate from the per-workspace admin/member role. Nobody is an admin until an operator makes them one, and a sign-up can never set its own role.

```bash
# 1. the account must exist: sign up in the app first
# 2. make it an admin (add --remote for the live database)
pnpm admin:promote you@example.com --remote
# undo
pnpm admin:promote you@example.com --demote --remote
# see the SQL without running it
pnpm admin:promote you@example.com --remote --dry-run
```

The command needs the Cloudflare login (`wrangler login`), validates the email strictly, refuses an unknown account and says what it did. Migrations that add the role columns (`0005`) must be applied to the live database **before** deploying code that reads them: `pnpm db:migrate:remote`, then `pnpm run deploy`.

## Going live with roles (v0.2.0)

Order matters, because the new code reads columns the old database does not have:

```bash
pnpm db:migrate:remote       # 1. apply migrations 0005 to 0007 (role columns, app settings, audit log): additive, safe on a live database
pnpm run deploy              # 2. then deploy the code that reads them
# 3. sign up in the app, then make that account the admin
pnpm admin:promote you@example.com --remote
# 4. sign in, open Administration > Settings, and switch public sign-ups on or off
```

`pnpm smoke:admin <address> --admin you@example.com:<password>` checks the whole admin surface against a running deployment (it creates and deletes only throwaway `@example.com` accounts and restores the sign-up setting). Without admin credentials it can sign up and promote a throwaway admin itself (`--promote remote`); that one cannot delete itself, so remove `smoke-admin-*@example.com` afterwards.

## Shipping a change

```bash
pnpm eval:gate     # typecheck, tests, production build
pnpm db:migrate:remote   # only when there is a new migration, and before the deploy that needs it
pnpm run deploy    # note: `pnpm deploy` without `run` is a different, built-in pnpm command
```

Roll back by deploying an earlier commit, or with `wrangler rollback` (code only: D1 migrations are forward-only, so write migrations that the previous version can still run against).

## Smoke tests leave data behind

`pnpm smoke:realtime` and `pnpm smoke:attachments` sign up throwaway `@example.com` users and boards. Run against a database that has real data only if you are happy to clean up afterwards; the first deployment's test data was wiped (the database was new, so everything in it was test data).

## Cost and limits

Everything used is on Cloudflare's free tier (Workers, D1, SQLite-backed Durable Objects). With D1 storage, attachment files count towards the database's quota (500 MB per database on the free plan, plus daily row-write limits); R2 has its own free allowance once enabled. The Worker is about 1.9 MB (375 KB gzipped). Observability is on in `wrangler.jsonc`, so requests appear in the dashboard's Workers logs.
