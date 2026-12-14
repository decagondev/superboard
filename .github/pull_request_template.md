## Summary
Closes #<!-- slice or bug issue number -->

- What changed and why?

## Slice / Verification Checklist
- [ ] `pnpm typecheck` passes with zero errors
- [ ] `pnpm test` passes
- [ ] `pnpm build` succeeds
- [ ] If schema changed: `pnpm db:generate` run and tested with `pnpm db:migrate:local`
- [ ] Updated `docs/DEVLOG.md` (if significant decision or milestone)
- [ ] Updated `docs/BUGS_AND_MITIGATIONS.md` (if bug fix or new pitfall found)
