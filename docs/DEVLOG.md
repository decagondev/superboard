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
