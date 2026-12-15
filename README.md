# Superboard — Modular Asana/Trello Clone (Cloudflare Workers + Hono + D1 + React)

A full-stack, edge-native project management application built with a **Modular Vertical Slice** architecture on Cloudflare Workers, Hono RPC, Cloudflare D1 (SQLite + Drizzle ORM), and React.

## Tech Stack

- **Runtime & Hosting:** Cloudflare Workers + Static Assets (`@cloudflare/vite-plugin`)
- **Backend API:** Hono + Hono RPC (`hc<AppType>`) + Zod validation
- **Database & ORM:** Cloudflare D1 (SQLite) + Drizzle ORM
- **Auth (Wave 0):** Better Auth (Drizzle D1 adapter)
- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS v4
- **Client State & DnD:** TanStack Query + `@dnd-kit/core`

## See it first

Not ready to run it? **[Take the screenshot tour](docs/TOUR.md)**: 19 captures of the real app, from sign-in to real-time sync and failure states, each linked to the slice and DEVLOG entry that built it.

![Superboard kanban board](docs/screenshots/board-kanban.png)

## Project site

The devlog, plan, quality evidence, gallery, bug register and engineering notes are also a generated static site: `pnpm site:dev` to read it locally (see [docs/SITE.md](docs/SITE.md)). It is **not published yet**; publishing waits for the owner's go-ahead, and this section will link to it once it is live.

## Live app

Superboard is deployed on Cloudflare Workers: https://superboard.tomtarpeydev.workers.dev (file attachments are stored in the database, so no R2 or card is needed; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Anyone can create an account, and email verification is not enforced yet.

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Copy local environment variables
cp .dev.vars.example .dev.vars

# 3. Create your Cloudflare D1 database (and paste database_id into wrangler.jsonc)
pnpm wrangler d1 create superboard-db

# 4. Generate & apply initial D1 migrations locally
pnpm db:generate
pnpm db:migrate:local

# 5. Start full-stack local dev server (React SPA + Hono Worker + local D1)
pnpm dev
```

## GitHub Repo, Issues & Project Board Bootstrap

1. Initialize git and push to a new GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "chore: initial project scaffolding and planning docs"
   gh repo create superboard --private --source=. --remote=origin --push
   ```
2. Run the GitHub bootstrap script to create all **Labels**, **Wave Milestones**, **8 Epic Issues**, and **24 Slice Tickets**:
   ```bash
   chmod +x scripts/github/bootstrap-github.sh
   ./scripts/github/bootstrap-github.sh
   ```
3. Follow `docs/GITHUB_PROJECT_SETUP.md` to configure your **Kanban Execution Board**, **Epic Tracker Board**, **Wave Roadmap**, and **Bug Triage** views in GitHub Projects v2.

## Documentation Map

| Document | Purpose |
| :--- | :--- |
| `docs/PRODUCT_ROADMAP.md` | Full breakdown of Waves, Epics, User Stories, Features, and Vertical Slices (`S01`–`S24`) |
| `docs/ARCHITECTURE.md` | Modular Vertical Slice architecture, Hono RPC, D1/Drizzle, and fractional indexing |
| `docs/METHODOLOGY.md` | Delivery workflow, DoR/DoD, trunk-based branching, and testing pyramid |
| `docs/GITHUB_PROJECT_SETUP.md` | Step-by-step GitHub Projects v2 views, custom fields, and automation rules |
| `CHANGELOG.md` | What shipped in each release, by wave and slice (generated) |
| `docs/RELEASE_CHECKLIST.md` | How a release is cut |
| `docs/TESTING.md` | The testing layers and the bugs each caught |
| `docs/KNOWN_GAPS.md` | What is unfinished or unverified, stated plainly |
| `docs/DEPLOYMENT.md` | What is deployed on Cloudflare, and how to set up or ship a change |
| `docs/SITE.md` | Building, auditing and (when approved) publishing the project site |
| `docs/TOUR.md` | Illustrated screenshot tour of the whole product (generated) |
| `docs/SCREENSHOTS.md` | How the screenshots are captured and how to add one |
| `docs/DEVLOG.md` | Living engineering journal (updated per slice/milestone) |
| `docs/BUGS_AND_MITIGATIONS.md` | Living register of active bugs, Cloudflare/D1 gotchas, and post-mortems |
| `docs/adr/` | Architecture Decision Records |
