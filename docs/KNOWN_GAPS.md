# Known Gaps

What is not finished, not verified, or deliberately left out, stated plainly. Nothing here is hidden elsewhere in the docs; each item points to where it is tracked.

## Deployment

- **The app is live.** It runs at https://superboard.vortixwave.com with D1, secrets and the real-time Durable Object (see `docs/DEPLOYMENT.md`). Attachments are stored in D1, so no payment method is needed.
- **Attachment files share the database's quota.** With D1 storage the cap is 5 MiB per file, and files count towards D1's free limits (500 MB per database, daily row writes). R2 (`pnpm run deploy -- --storage r2`) lifts the cap to 10 MB but needs a payment method.
- **Real R2 has not been exercised.** The R2 backend passes the same tests and local smoke test as D1, but has only run against local R2 and an in-memory double, never a real bucket.
- **Sign-up is open until an admin closes it.** A fresh deployment lets anyone create an account, and email verification is not enforced (see Security). Once an admin exists (`pnpm admin:promote`), the switch is under Administration > Settings; with sign-ups closed, anyone holding a workspace invitation can still join (see Access control).
- **The client pre-checks files against 10 MB**, so on the D1 backend a 6 MB file is uploaded and then refused by the server (with a clear message) instead of being caught up front.
- Deploys are manual (`pnpm run deploy`); there is no CI deployment of the app, and D1 migrations are applied by hand before the deploy that needs them.

## Security

- **Email verification is not enforced** (RISK-07, status Open). Invite acceptance requires the invitee's email to match the session user, but without verification someone could register with another person's address. Enable verification before production.
- **Uploaded files are not virus-scanned.** They are validated by type, size and content.
- **File cleanup is best effort** (RISK-10): if a purge fails after the database rows are deleted, stored files (D1 chunks or R2 objects) are orphaned and logged. A reconciliation sweep is not built.

## Accessibility

- **Colour contrast of the app has not been audited.** axe's contrast rule needs rendering, so it is off in the component tests. The project site is audited for contrast; the app is not.
- **Keyboard drag-and-drop is not tested end to end.** The drag handle exists, is named and passes axe, and the announcements are unit-tested, but dnd-kit needs real layout for collisions. A manual pass with Tab, Space and the arrow keys is still outstanding, as is a real-browser check of the member-removal `kick` (BUG-009, BUG-010; the `kick` and socket close are verified over real WebSockets on Cloudflare by the smoke test, but not in a browser).
- **The single-key `N` shortcut cannot be turned off** (it is guarded to never fire while typing, and the palette is the primary path).
- **A drag announcement may be wrong.** The screen-reader announcement was seen to say "position 2 of 2" in a three-card list once; not yet investigated.

## Access control

- **Closing sign-ups still allows invitations.** When the admin closes public sign-up, a person with a valid workspace invitation for their email can still create an account, as the owner chose. Any signed-in user who can invite to a workspace can therefore bring a new person in. A stricter option (only invitations from platform admins count, or a separate "invitations may bypass" switch) is not built.

- **Email cannot be changed by the user.** The Account page shows it read-only; an admin can change it under Users. Changing it safely would need email verification, which the app cannot send.
- **Admin-created users get a password you hand over.** The app sends no email, so there is no invitation link, no reset-by-email and no forced password change at first sign-in; tell the person their initial password and ask them to change it on the Account page (S40).
- **Deleting a user deletes their workspaces.** A user who owns a workspace shared with others takes it, and everything in it, with them. The impact preview shows this and the admin must repeat the email, but there is no "transfer ownership" step.

## Real-time

- **Presence counts sockets.** One person with two tabs counts twice.
- **No echo suppression.** The person who makes a change also refetches. This is deliberate (simplicity, and correct with several tabs).

## Product

- **A developer-facing subtitle is still in the header.** "Cloudflare Workers · Hono RPC · D1 · React" appears on every screen.
- **Sign-in is email and password only.**

## This site

- **The docs site is deployed by hand.** It is live at https://superboard-devlog.vortixwave.com, but only `pnpm site:deploy -- --owner-approved` updates it; the CI workflow is off (`SITE_DEPLOY_ENABLED` is not set), so it can lag the repository. See `docs/SITE.md` in the repository.
- **The Projects board is private.** The plan pages link to GitHub issues (the repository is public) but not to the board, which only the owner can open unless the project is made public.
- **Devlog entries are numbered, not dated.** The entries carry no dates and the repository history was rewritten when the project was renamed, so commit dates would mislead.
- **Test counts and the board view are snapshots.** They are committed files refreshed with `pnpm site:snapshot`, not live data, and the pages say when they were taken.
