# Superboard: a screenshot tour

A look at the whole product without running it. Every image here is captured from the real production build by `pnpm shots` (see [SCREENSHOTS.md](SCREENSHOTS.md)), using a fixed demo workspace and a frozen clock, so the tour is regenerated, never hand-edited.

**Contents:** [Getting in](#getting-in) · [Workspaces and boards](#workspaces-and-boards) · [Working on cards](#working-on-cards) · [Other ways to see the work](#other-ways-to-see-the-work) · [Live and fast](#live-and-fast) · [Administration and accounts](#administration-and-accounts) · [When things go wrong](#when-things-go-wrong)

## Getting in

Email and password accounts, with a personal workspace created on sign-up.

### Sign in

![Screenshot: Sign in](screenshots/sign-in.png)

The sign-in screen. Superboard uses email and password sessions; new users switch to Create Account.

<sub>Built in slice **S04** (Better Auth + D1 Session Middleware & Auth UI) · [DEVLOG Entry #005](DEVLOG.md#entry-005--s04-better-auth--d1-session-middleware--auth-ui-12)</sub>

### Create an account

![Screenshot: Create an account](screenshots/create-account.png)

The sign-up form. Creating an account also creates a personal workspace with you as its admin.

<sub>Built in slice **S05** (Workspace Creation, Listing & Switcher) · [DEVLOG Entry #006](DEVLOG.md#entry-006--s05-workspace-creation-listing--switcher-13)</sub>

## Workspaces and boards

A workspace holds members and boards. A new board starts empty and fills with lists and cards.

### Workspace dashboard

![Screenshot: Workspace dashboard](screenshots/workspace-dashboard.png)

A workspace with its members, the invite form and board cards. Starred boards are pinned in the sidebar, and the header offers the command palette.

<sub>Built in slice **S07** (Board CRUD, Color Themes & Favorites) · [DEVLOG Entry #008](DEVLOG.md#entry-008--s07-board-crud-color-themes--favorites-15)</sub>

### Empty board

![Screenshot: Empty board](screenshots/empty-board.png)

A brand-new board starts empty and invites you to add its first list.

<sub>Built in slice **S08** (List CRUD & Inline Column Renaming) · [DEVLOG Entry #009](DEVLOG.md#entry-009--s08-list-crud--inline-column-renaming-16)</sub>

### Kanban board

![Screenshot: Kanban board](screenshots/board-kanban.png)

A board with its columns and cards. Cards show labels, priority, due date, subtask progress and the assignee; the header shows live sync and the view switcher.

<sub>Built in slice **S09** (Task Quick-Add, Inline Completion & Deletion) · [DEVLOG Entry #010](DEVLOG.md#entry-010--s09-task-quick-add-inline-completion--deletion-17)</sub>

### On a phone

![Screenshot: On a phone](screenshots/mobile-board.png)

The layout adapts to small screens: the sidebar stacks above the content and the columns scroll sideways.

<sub>Built in slice **S07** (Board CRUD, Color Themes & Favorites) · [DEVLOG Entry #008](DEVLOG.md#entry-008--s07-board-crud-color-themes--favorites-15)</sub>

## Working on cards

Move, filter, open and discuss cards.

### Dragging a card

![Screenshot: Dragging a card](screenshots/board-drag.png)

Dragging a card between columns. The card follows the pointer, the target column highlights, and the move is saved the moment it is dropped, with a rollback if the server refuses.

<sub>Built in slice **S10** (Within-Column & Cross-Column Task Drag-and-Drop) · [DEVLOG Entry #011](DEVLOG.md#entry-011--s10-within-column--cross-column-task-drag-and-drop-18)</sub>

### Filtering a board

![Screenshot: Filtering a board](screenshots/board-filtered.png)

The filter bar combines text search, assignee, priority and label filters. Here, urgent cards labelled Bug. The summary counts what matches, and the filters live in the URL so a view can be shared.

<sub>Built in slice **S18** (Board Filter Bar & Instant Search) · [DEVLOG Entry #019](DEVLOG.md#entry-019--s18-board-filter-bar--instant-search-26)</sub>

### Task details

![Screenshot: Task details](screenshots/task-drawer.png)

Clicking a card opens the task drawer: priority, due date, assignee, labels, a subtask checklist with progress, a markdown description with live preview, attachments and the comment thread.

<sub>Built in slice **S13** (Task Detail Slide-Over (Description, Priority, Due Date)) · [DEVLOG Entry #014](DEVLOG.md#entry-014--s13-task-detail-slide-over-description-priority-due-date-21)</sub>

### Comment thread

![Screenshot: Comment thread](screenshots/task-comments.png)

Comments render markdown safely, show the author and a relative time, and only the author sees the delete control.

<sub>Built in slice **S17** (Task Comments & Activity Feed) · [DEVLOG Entry #018](DEVLOG.md#entry-018--s17-task-comments--activity-feed-25)</sub>

### Attachments

![Screenshot: Attachments](screenshots/task-attachments.png)

Files are validated by size, type and content, then stored in R2. Images preview inline and every file can be downloaded or removed by its uploader or an admin.

<sub>Built in slice **S22** (Cloudflare R2 File Attachments) · [DEVLOG Entry #023](DEVLOG.md#entry-023--s22-cloudflare-r2-file-attachments-30)</sub>

## Other ways to see the work

The same data as a table, a calendar and a personal cross-board inbox.

### List view

![Screenshot: List view](screenshots/list-view.png)

The same board as a table grouped by section. Sections collapse, and title, assignee, due date, priority and labels can all be edited inline.

<sub>Built in slice **S19** (Asana-Style Collapsible List View) · [DEVLOG Entry #020](DEVLOG.md#entry-020--s19-asana-style-collapsible-list-view-27)</sub>

### Calendar view

![Screenshot: Calendar view](screenshots/calendar-view.png)

Cards with due dates sit on a month grid. Drag one to another day to reschedule it, or drop it on the No due date panel to clear its date.

<sub>Built in slice **S20** (Monthly Calendar View) · [DEVLOG Entry #021](DEVLOG.md#entry-021--s20-monthly-calendar-view-28)</sub>

### My Tasks

![Screenshot: My Tasks](screenshots/my-tasks.png)

Everything assigned to you across every board, grouped into Overdue, Today, Upcoming and No date. Opening a task keeps you in the inbox.

<sub>Built in slice **S21** (My Tasks Cross-Board Inbox) · [DEVLOG Entry #022](DEVLOG.md#entry-022--s21-my-tasks-cross-board-inbox-29)</sub>

## Live and fast

Real-time collaboration and keyboard-first navigation.

### Real-time sync

![Screenshot: Real-time sync](screenshots/realtime-sync.png)

Two people on one board. When Grace adds a card it appears in Ada's window without a refresh, and the header shows that two people are online.

<sub>Built in slice **S23** (Real-Time Board Sync via Cloudflare Durable Objects) · [DEVLOG Entry #024](DEVLOG.md#entry-024--s23-real-time-board-sync-via-cloudflare-durable-objects-31)</sub>

### Command palette

![Screenshot: Command palette](screenshots/command-palette.png)

Ctrl+K opens a palette to jump to boards, switch views, clear filters or add a card by simply typing its title and choosing a list.

<sub>Built in slice **S24** (Keyboard Shortcuts, Command Palette & Audit Polish) · [DEVLOG Entry #025](DEVLOG.md#entry-025--s24-keyboard-shortcuts-command-palette--audit-polish-32)</sub>

### Keyboard focus

![Screenshot: Keyboard focus](screenshots/keyboard-focus.png)

Every control has a visible focus ring, and each card has its own Move button, so cards can be picked up and dragged with Space and the arrow keys.

<sub>Built in slice **S24** (Keyboard Shortcuts, Command Palette & Audit Polish) · [DEVLOG Entry #025](DEVLOG.md#entry-025--s24-keyboard-shortcuts-command-palette--audit-polish-32)</sub>

## Administration and accounts

A platform admin manages users and the sign-up switch; every user has an Account page.

### Administration: overview

![Screenshot: Administration: overview](screenshots/admin-overview.png)

The admin area opens on an overview: users, admins, disabled accounts, workspaces, boards, tasks, files and storage, and whether public sign-ups are open. Only platform administrators see the Administration link.

<sub>Built in slice **S39** (Admin Dashboard UI) · [DEVLOG Entry #046](DEVLOG.md#entry-046--s39-admin-dashboard-ui-100)</sub>

### Administration: users

![Screenshot: Administration: users](screenshots/admin-users.png)

Every account in one table, with search, role and status filters. An admin can add a user (with a generated password to hand over), edit, reset a password, disable or enable, and delete. You cannot disable or delete yourself.

<sub>Built in slice **S39** (Admin Dashboard UI) · [DEVLOG Entry #046](DEVLOG.md#entry-046--s39-admin-dashboard-ui-100)</sub>

### Deleting a user shows what goes with them

![Screenshot: Deleting a user shows what goes with them](screenshots/admin-delete-user.png)

Delete is deliberate: the dialog lists exactly what would be removed (workspaces they own and who loses access, comments, files, tasks that become unassigned) and stays disabled until the account's email is typed.

<sub>Built in slice **S38** (Admin User Management API) · [DEVLOG Entry #045](DEVLOG.md#entry-045--s38-admin-user-management-api-99)</sub>

### Administration: sign-up switch

![Screenshot: Administration: sign-up switch](screenshots/admin-settings.png)

One switch decides whether anyone can create an account. When it is off, only a person with a valid workspace invitation can sign up, and an admin can always add people under Users.

<sub>Built in slice **S37** (App Settings & Sign-Up Gate) · [DEVLOG Entry #044](DEVLOG.md#entry-044--s37-app-settings--sign-up-gate-98)</sub>

### Administration: audit log

![Screenshot: Administration: audit log](screenshots/admin-audit.png)

Everything an administrator does is recorded, newest first, with who did it and to whom. The log is append-only: there is no way to edit or delete an entry.

<sub>Built in slice **S38** (Admin User Management API) · [DEVLOG Entry #045](DEVLOG.md#entry-045--s38-admin-user-management-api-99)</sub>

### Sign-in when sign-ups are closed

![Screenshot: Sign-in when sign-ups are closed](screenshots/signup-closed.png)

With public sign-ups switched off, the sign-in screen drops the Create Account tab and explains. Someone holding an invitation can still reach the sign-up form.

<sub>Built in slice **S37** (App Settings & Sign-Up Gate) · [DEVLOG Entry #044](DEVLOG.md#entry-044--s37-app-settings--sign-up-gate-98)</sub>

### Account

![Screenshot: Account](screenshots/account-page.png)

Every user has an Account page: display name, password (changing it signs out every other device), their role in the app (separate from their workspace roles), their workspaces, and the devices they are signed in on.

<sub>Built in slice **S40** (User Account Page) · [DEVLOG Entry #047](DEVLOG.md#entry-047--s40-user-account-page-101)</sub>

## When things go wrong

Failures are handled in the open: nothing silently shows a state the server does not have.

### A failed move

![Screenshot: A failed move](screenshots/failed-move.png)

If the server refuses a drag, the card snaps back and a toast explains what happened, so the board never shows a state the server does not have.

<sub>Built in slice **S10** (Within-Column & Cross-Column Task Drag-and-Drop) · [DEVLOG Entry #011](DEVLOG.md#entry-011--s10-within-column--cross-column-task-drag-and-drop-18)</sub>

### Error boundary

![Screenshot: Error boundary](screenshots/error-boundary.png)

If a view hits an unexpected error (here, malformed data from the API), only that part of the app is replaced by a recovery card; the sidebar and header keep working.

<sub>Built in slice **S24** (Keyboard Shortcuts, Command Palette & Audit Polish) · [DEVLOG Entry #025](DEVLOG.md#entry-025--s24-keyboard-shortcuts-command-palette--audit-polish-32)</sub>

---

_Generated by `pnpm tour` from `docs/screenshots/index.json` and `docs/DEVLOG.md`. Do not edit by hand._
