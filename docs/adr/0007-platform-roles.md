# ADR-0007: Platform Roles on Our Own Routes, Not Better Auth's Admin Plugin

- **Status:** Accepted
- **Date:** 2026-12-15

## Context
The app needs an administrator who can manage users and switch sign-ups on and off (epic E11). Superboard already has **per-workspace roles** (`admin` or `member` in `workspace_members`) that control what someone can do inside one workspace. The new concept is different: a **platform role** that controls the whole app. Better Auth ships an optional admin plugin (roles, ban, create user, set role, list users, remove user, impersonation).

## Decision
- A platform role lives on the user: **`users.role`** (`user` default, `admin`) and **`users.disabled`**. They are named and documented apart from the workspace roles: nothing about workspace membership grants platform access, and the reverse.
- Better Auth only **exposes** the two fields on the session (as `additionalFields` with `input: false`, so a sign-up or profile update can never set them; this is tested and mutation-checked). The admin features are our own Hono routes (S37 to S38) behind one guard, `requireSiteAdmin`, mounted on a whole `/api/admin/*` group so a new route cannot be left unguarded.
- **No code path grants admin automatically.** The first admin is made by an operator with `pnpm admin:promote <email>` (local or `--remote`), which edits the database directly and validates its input.
- A **disabled** user cannot start a session (checked after the password is verified, so the disabled state is not revealed to someone without the credentials) and their existing sessions stop working at once and are deleted.
- An unknown role value in the database is read as a normal user, never as an admin.

## Alternatives considered
- **Better Auth's admin plugin.** Less code to write, but: its `banned` model and impersonation feature are more than we want (impersonation is a standing risk); we need an impact preview before deleting a user, an audit log and last-admin protection, which we would build around it anyway; and our tests run the real routes against an in-memory SQL engine, which is simpler with routes we own. We still use Better Auth for sessions and password hashing.
- **First account becomes admin / an `ADMIN_EMAIL` secret.** Both grant admin automatically, to whoever signs up first or to anyone who obtains that email address. The owner chose an explicit promote command.
- **Reuse the workspace role.** Would make every workspace admin a platform admin.

## Consequences
- **Positive:** a small, auditable surface for privilege; the guard is one function; the role check reads the database on every request, so demoting or disabling someone takes effect immediately (no cached claim to expire).
- **Negative:** one extra column read per authenticated request (it rides on the session lookup that already happens); we maintain the admin routes ourselves; the first admin needs command-line access to the database (`wrangler` and the Cloudflare login).
