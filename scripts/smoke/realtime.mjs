/**
 * End-to-end smoke test for real-time board sync (S23) against a RUNNING local Worker:
 *   pnpm exec wrangler dev --local --port 8787     (needs .dev.vars; see .dev.vars.example)
 *   node scripts/smoke/realtime.mjs [http://127.0.0.1:8787]
 *
 * Unlike the unit tests (which use in-memory fakes), this drives the real workerd runtime:
 * Better Auth sessions, the BoardRoom Durable Object, the 101 upgrade and WebSocket fan-out.
 * Exits non-zero on the first failed check.
 */
const BASE = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const WS_BASE = BASE.replace(/^http/, "ws");
const run = Date.now().toString(36);

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  -> ${detail}`}`);
  if (!ok) failed++;
};

function cookieFrom(res) {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

async function signUp(name) {
  const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ name, email: `${name.toLowerCase()}-${run}@example.com`, password: "Password123!" }),
  });
  if (!res.ok) throw new Error(`sign-up failed for ${name}: ${res.status} ${await res.text()}`);
  return { cookie: cookieFrom(res), email: `${name.toLowerCase()}-${run}@example.com` };
}

async function api(cookie, path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

/** Opens a socket (Origin + Cookie headers are an undici extension) and records messages. */
function open(cookie, boardId, origin = ORIGIN) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/api/boards/${boardId}/ws`, { headers: { cookie, origin } });
    const sock = { ws, messages: [], closed: null, waiters: [] };
    ws.onmessage = (ev) => {
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        m = ev.data;
      }
      sock.messages.push(m);
      sock.waiters = sock.waiters.filter((w) => !w(m));
    };
    ws.onclose = (ev) => {
      sock.closed = ev.code;
      for (const w of sock.waiters) w(null);
    };
    ws.onopen = () => resolve(sock);
    ws.onerror = () => reject(new Error("socket error"));
  });
}

const until = (sock, predicate, ms = 4000) =>
  new Promise((resolve) => {
    const hit = sock.messages.find(predicate);
    if (hit) return resolve(hit);
    const t = setTimeout(() => resolve(null), ms);
    sock.waiters.push((m) => {
      if (m && predicate(m)) {
        clearTimeout(t);
        resolve(m);
        return true;
      }
      return false;
    });
  });

const rejects = (cookie, boardId, origin) =>
  new Promise((resolve) => {
    const ws = new WebSocket(`${WS_BASE}/api/boards/${boardId}/ws`, { headers: { cookie, ...(origin ? { origin } : {}) } });
    ws.onopen = () => {
      ws.close();
      resolve(false);
    };
    ws.onerror = () => resolve(true);
    ws.onclose = () => resolve(true);
  });

try {
  const ada = await signUp("Ada");
  const bob = await signUp("Bob");
  const eve = await signUp("Eve"); // never invited
  const wsList = await api(ada.cookie, "/api/workspaces");
  const workspaceId = wsList.json.workspaces[0].id;
  const board = await api(ada.cookie, "/api/boards", "POST", { workspaceId, name: "Realtime smoke" });
  const boardId = board.json.board.id;
  const list = await api(ada.cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  const listId = list.json.list.id;

  // Bob joins Ada's workspace through the real invite flow.
  const invite = await api(ada.cookie, `/api/workspaces/${workspaceId}/invites`, "POST", { email: bob.email, role: "member" });
  await api(bob.cookie, `/api/workspaces/invites/${invite.json.invite.token}/accept`, "POST");
  const bobId = (await api(bob.cookie, "/api/me")).json.user.id;

  // 1. real upgrade + presence
  const a = await open(ada.cookie, boardId);
  check("member connects (real 101 upgrade)", a.ws.readyState === WebSocket.OPEN);
  check("receives presence count 1", !!(await until(a, (m) => m.type === "presence" && m.count === 1)));
  const b = await open(bob.cookie, boardId);
  check("second member sees presence count 2", !!(await until(b, (m) => m.type === "presence" && m.count === 2)));
  check("first member is told about the newcomer", !!(await until(a, (m) => m.type === "presence" && m.count === 2)));

  // 2. a teammate's change reaches the other client
  const created = await api(bob.cookie, "/api/tasks", "POST", { boardId, listId, title: "Made by Bob" });
  check("task created over HTTP", created.status === 201);
  const ev = await until(a, (m) => m.type === "invalidate" && m.scope === "tasks");
  check("Ada receives a 'tasks' invalidation for Bob's change", !!ev);
  check("event is attributed to Bob and carries no content", ev?.by === bobId && !JSON.stringify(ev).includes("Made by Bob"));
  check("Bob also receives it (no echo suppression server-side)", !!(await until(b, (m) => m.type === "invalidate" && m.scope === "tasks")));

  // 3. other scopes
  const taskId = created.json.task.id;
  await api(ada.cookie, `/api/tasks/${taskId}/comments`, "POST", { body: "hello" });
  check("comment -> 'comments' event with taskId", !!(await until(b, (m) => m.scope === "comments" && m.taskId === taskId)));
  await api(ada.cookie, "/api/lists", "POST", { boardId, title: "Done" });
  check("list -> 'lists' event", !!(await until(b, (m) => m.scope === "lists")));

  // 4. keep-alive is answered by the runtime without waking the object
  a.ws.send("ping");
  check("ping is answered with pong", !!(await until(a, (m) => m === "pong")));

  // 5. access control on the upgrade
  check("non-member (Eve) is refused", await rejects(eve.cookie, boardId, ORIGIN));
  check("no session is refused", await rejects("", boardId, ORIGIN));
  check("cross-site Origin is refused (CSWSH)", await rejects(ada.cookie, boardId, "https://evil.example"));
  check("unknown board is refused", await rejects(ada.cookie, "no-such-board", ORIGIN));

  // 6. removing a member stops their feed: they are told explicitly, and nothing reaches them afterwards
  const removed = await api(ada.cookie, `/api/workspaces/${workspaceId}/members/${bobId}`, "DELETE");
  check("admin removes Bob", removed.status === 200);
  check("Bob is told he was removed (kick message)", !!(await until(b, (m) => m.type === "kick" && m.userId === bobId)));
  const seen = b.messages.length;
  await api(ada.cookie, "/api/tasks", "POST", { boardId, listId, title: "After Bob left" });
  check("Ada still receives changes", !!(await until(a, (m) => m.type === "invalidate" && m.scope === "tasks" && m.by !== bobId && a.messages.filter((x) => x.scope === "tasks").length >= 2)));
  await new Promise((r) => setTimeout(r, 500));
  check("Bob receives nothing after being removed", b.messages.length === seen, `${b.messages.length - seen} new message(s)`);
  check("Bob's socket is no longer open", b.ws.readyState !== WebSocket.OPEN, `readyState=${b.ws.readyState}`);
  check("Ada sees presence drop to 1", !!(await until(a, (m) => m.type === "presence" && m.count === 1)));
  check("Bob can no longer reconnect", await rejects(bob.cookie, boardId, ORIGIN));

  a.ws.close();
} catch (err) {
  console.error("FAIL  smoke test crashed:", err);
  failed++;
}

console.log(failed === 0 ? "\nALL REALTIME SMOKE CHECKS PASSED" : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
