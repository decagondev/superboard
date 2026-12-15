# Deploying Superboard to Cloudflare

The application is one Worker (`superboard`): the React app as static assets, the Hono API, a D1 database, an R2 bucket for attachments and the `BoardRoom` Durable Object. This page records what exists on the Cloudflare account and how to repeat or change it. (The docs site is a separate Worker, `superboard-site`, see `docs/SITE.md`.)

## Current state

| Piece | State |
| :-- | :-- |
| Worker `superboard` | Deployed: https://superboard.tomtarpeydev.workers.dev |
| D1 `superboard-db` (id in `wrangler.jsonc`, region WEUR) | Created; all migrations applied |
| Durable Object `BoardRoom` (SQLite-backed, migration `v1`) | Created by the first deploy |
| Secrets `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Set with `wrangler secret put` (values are not in the repository) |
| R2 bucket `superboard-attachments` | Not created (R2 needs a payment method). The Worker runs without the binding and attachment endpoints answer `503` |

Verified on the live deployment: `/api/health` reports D1 connected, sign-up and session work in a real browser, and `pnpm smoke:realtime` passes all 22 checks against it (real Durable Object and WebSockets, including the member-removal `kick`).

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

`BETTER_AUTH_URL` must be the address people use in the browser (the `workers.dev` address or a custom domain); Better Auth uses it as its base and trusted origin, and the WebSocket route checks `Origin` against the request host.

## Attachments and R2 (optional, needs a card)

Cloudflare requires a payment method on file to enable R2, even though R2 has a free tier. To keep deployment free of that, the R2 binding stays in `wrangler.jsonc` (so local development, the screenshot tool and the smoke test keep using a simulated bucket), and **`pnpm run deploy` leaves it out of the built config when the account has no such bucket**. The Worker then runs with attachments off (their endpoints answer `503`).

If you do want R2 later: enable it in the dashboard (R2), run `wrangler r2 bucket create superboard-attachments`, and `pnpm run deploy` again; the script finds the bucket and keeps the binding. Then `pnpm smoke:attachments https://<your-worker-address>` checks real R2.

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

Everything used is on Cloudflare's free tier (Workers, D1, SQLite-backed Durable Objects; R2 once enabled). The Worker is about 1.9 MB (375 KB gzipped). Observability is on in `wrangler.jsonc`, so requests appear in the dashboard's Workers logs.
