/**
 * Seeds a LOCAL dev server with a demo workspace so there is something to look at.
 *   pnpm dev                       (in one terminal)
 *   node scripts/dev/seed.mjs      (in another; optional arg: base URL, default http://localhost:5173)
 *
 * Demo logins (local development only; these accounts exist only in your local database):
 *   ada@example.com   / Password123!   (workspace admin)
 *   grace@example.com / Password123!   (member, invited by Ada)
 * Safe to re-run: existing accounts are signed in instead of re-created, and boards are skipped if present.
 */
const BASE = (process.argv[2] ?? "http://localhost:5173").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const PASSWORD = "Password123!";

const cookieFrom = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

async function session(name, email) {
  const headers = { "content-type": "application/json", origin: ORIGIN };
  let res = await fetch(`${BASE}/api/auth/sign-up/email`, { method: "POST", headers, body: JSON.stringify({ name, email, password: PASSWORD }) });
  if (!res.ok) res = await fetch(`${BASE}/api/auth/sign-in/email`, { method: "POST", headers, body: JSON.stringify({ email, password: PASSWORD }) });
  if (!res.ok) throw new Error(`could not sign in ${email}: ${res.status} ${await res.text()}`);
  return cookieFrom(res);
}

const call = (cookie) => async (path, method = "GET", body) => {
  const res = await fetch(`${BASE}${path}`, { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json)}`);
  return json;
};

// SEED_TODAY=YYYY-MM-DD anchors all relative due dates, so screenshots are repeatable.
const anchor = process.env.SEED_TODAY ? new Date(`${process.env.SEED_TODAY}T12:00:00Z`).getTime() : Date.now();
const day = (offset) => new Date(anchor + offset * 86400000).toISOString().slice(0, 10);

const ada = call(await session("Ada Lovelace", "ada@example.com"));
const graceCookie = await session("Grace Hopper", "grace@example.com");
const grace = call(graceCookie);

const adaId = (await ada("/api/me")).user.id;
const graceId = (await grace("/api/me")).user.id;
const workspaces = (await ada("/api/workspaces")).workspaces;
const ws = workspaces.find((w) => /Ada/.test(w.name)) ?? workspaces[0];

// Grace joins Ada's workspace through the real invite flow
const members = (await ada(`/api/workspaces/${ws.id}/members`)).members;
if (!members.some((m) => m.userId === graceId)) {
  const inv = await ada(`/api/workspaces/${ws.id}/invites`, "POST", { email: "grace@example.com", role: "member" });
  await grace(`/api/workspaces/invites/${inv.invite.token}/accept`, "POST");
}

const existing = (await ada(`/api/boards?workspaceId=${ws.id}`)).boards;
if (existing.some((b) => b.name === "Product Launch")) {
  console.log("Demo data already present, nothing to do.");
} else {
  const board = (await ada("/api/boards", "POST", { workspaceId: ws.id, name: "Product Launch", color: "#8b5cf6" })).board;
  await ada(`/api/boards/${board.id}`, "PATCH", { isFavorite: true });

  const lists = {};
  for (const title of ["Backlog", "In Progress", "In Review", "Done"]) {
    lists[title] = (await ada("/api/lists", "POST", { boardId: board.id, title })).list.id;
  }

  const labels = {};
  for (const [name, color] of [["Bug", "#ef4444"], ["Feature", "#3b82f6"], ["Design", "#ec4899"], ["Infra", "#f59e0b"], ["Docs", "#10b981"]]) {
    labels[name] = (await ada("/api/labels", "POST", { boardId: board.id, name, color })).label.id;
  }

  async function card(list, title, { priority, due, assignee, labelNames = [], description, done, subtasks = [] } = {}) {
    const t = (await ada("/api/tasks", "POST", { boardId: board.id, listId: lists[list], title })).task;
    const patch = {};
    if (priority) patch.priority = priority;
    if (due !== undefined) patch.dueDate = day(due);
    if (assignee) patch.assigneeId = assignee;
    if (description) patch.description = description;
    if (done) patch.isCompleted = true;
    if (Object.keys(patch).length) await ada(`/api/tasks/${t.id}`, "PATCH", patch);
    if (labelNames.length) await ada(`/api/tasks/${t.id}/labels`, "PUT", { labelIds: labelNames.map((n) => labels[n]) });
    for (const [i, s] of subtasks.entries()) {
      const sub = (await ada("/api/tasks", "POST", { boardId: board.id, listId: lists[list], title: s.title, parentTaskId: t.id })).task;
      if (s.done) await ada(`/api/tasks/${sub.id}`, "PATCH", { isCompleted: true });
      void i;
    }
    return t;
  }

  await card("Backlog", "Write launch announcement", { priority: "medium", due: 9, assignee: graceId, labelNames: ["Docs"] });
  await card("Backlog", "Set up status page", { priority: "low", labelNames: ["Infra"] });
  await card("Backlog", "Localise onboarding emails", { priority: "low", due: 21, labelNames: ["Feature"] });

  const login = await card("In Progress", "Fix login redirect loop on Safari", {
    priority: "urgent",
    due: -2,
    assignee: adaId,
    labelNames: ["Bug"],
    description: "## What's happening\nUsers on **Safari 17** get bounced between `/login` and `/` after signing in.\n\n- Reproduces only with third-party cookies blocked\n- Session cookie is set but not read on the redirect\n\n### Next steps\n1. Confirm with a HAR capture\n2. Check `SameSite` on the session cookie\n\nSee [the auth docs](https://example.com/docs/auth).",
    subtasks: [{ title: "Reproduce on Safari 17", done: true }, { title: "Capture HAR", done: true }, { title: "Patch cookie attributes" }, { title: "Add regression test" }],
  });
  await ada(`/api/tasks/${login.id}/comments`, "POST", { body: "I can reproduce this with cookies blocked. Looking at the `SameSite` setting now." });
  await grace(`/api/tasks/${login.id}/comments`, "POST", { body: "Thanks! Let me know if you want a second pair of eyes on the redirect logic." });

  await card("In Progress", "Design pricing page", { priority: "high", due: 0, assignee: graceId, labelNames: ["Design", "Feature"], subtasks: [{ title: "Wireframes", done: true }, { title: "Visual design" }, { title: "Review with team" }] });
  await card("In Progress", "Migrate images to object storage", { priority: "medium", due: 3, assignee: adaId, labelNames: ["Infra"] });
  await card("In Review", "Dark mode for dashboard", { priority: "medium", due: 5, assignee: graceId, labelNames: ["Design", "Feature"] });
  await card("In Review", "Rate-limit the public API", { priority: "high", due: 1, assignee: adaId, labelNames: ["Infra"] });
  await card("Done", "Set up CI pipeline", { priority: "medium", assignee: adaId, labelNames: ["Infra"], done: true });
  await card("Done", "Ship v0.1 to staging", { priority: "high", assignee: graceId, done: true });

  const site = (await ada("/api/boards", "POST", { workspaceId: ws.id, name: "Marketing Site", color: "#10b981" })).board;
  for (const t of ["Ideas", "Drafting", "Published"]) await ada("/api/lists", "POST", { boardId: site.id, title: t });
  console.log("Seeded: 2 boards, 4 lists, 5 labels, 9 cards with subtasks, comments, assignees and due dates.");
}
console.log(`Open ${BASE} and sign in as ada@example.com (see the header of scripts/dev/seed.mjs for the demo password).`);
