/**
 * End-to-end smoke test for R2 attachments (S22) against a RUNNING local Worker:
 *   pnpm exec wrangler dev --local --port 8787
 *   node scripts/smoke/attachments.mjs [http://127.0.0.1:8787]
 * Uses workerd's real (local) R2 implementation rather than the in-memory test double.
 */
const BASE = (process.argv[2] ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const run = Date.now().toString(36);
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `  -> ${detail}`}`);
  if (!ok) failed++;
};
const cookieFrom = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
async function signUp(name) {
  const email = `${name}-${run}@example.com`;
  const r = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ name, email, password: "Password123!" }),
  });
  return { cookie: cookieFrom(r), email };
}
async function api(cookie, path, method = "GET", body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
const upload = async (cookie, taskId, name, type, bytes) => {
  const form = new FormData();
  form.set("file", new File([bytes], name, { type }));
  const r = await fetch(`${BASE}/api/tasks/${taskId}/attachments`, { method: "POST", headers: { cookie }, body: form });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6, 5]);
try {
  const ada = await signUp("ada");
  const eve = await signUp("eve");
  const ws = (await api(ada.cookie, "/api/workspaces")).json.workspaces[0].id;
  const boardId = (await api(ada.cookie, "/api/boards", "POST", { workspaceId: ws, name: "R2 smoke" })).json.board.id;
  const listId = (await api(ada.cookie, "/api/lists", "POST", { boardId, title: "L" })).json.list.id;
  const taskId = (await api(ada.cookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id;

  const up = await upload(ada.cookie, taskId, "pic.png", "image/png", PNG);
  check("upload to real local R2 -> 201", up.status === 201, JSON.stringify(up.json));
  const id = up.json.attachment?.id;

  const dl = await fetch(`${BASE}/api/tasks/${taskId}/attachments/${id}/download`, { headers: { cookie: ada.cookie } });
  const bytes = new Uint8Array(await dl.arrayBuffer());
  check("download returns the exact bytes", dl.status === 200 && bytes.length === PNG.length && PNG.every((b, i) => bytes[i] === b));
  check("download is an attachment with hardening headers", /^attachment/.test(dl.headers.get("content-disposition") ?? "") && dl.headers.get("x-content-type-options") === "nosniff");
  const prev = await fetch(`${BASE}/api/tasks/${taskId}/attachments/${id}/download?disposition=inline`, { headers: { cookie: ada.cookie } });
  check("image preview is served inline", /^inline/.test(prev.headers.get("content-disposition") ?? ""));
  await prev.arrayBuffer();

  check("spoofed PNG (HTML bytes) is rejected 415", (await upload(ada.cookie, taskId, "evil.png", "image/png", new TextEncoder().encode("<script>alert(1)</script>"))).status === 415);
  check("SVG is rejected 415", (await upload(ada.cookie, taskId, "x.svg", "image/svg+xml", new TextEncoder().encode("<svg/>"))).status === 415);
  check("outsider cannot download", (await fetch(`${BASE}/api/tasks/${taskId}/attachments/${id}/download`, { headers: { cookie: eve.cookie } })).status === 403);
  check("outsider cannot upload", (await upload(eve.cookie, taskId, "a.png", "image/png", PNG)).status === 403);

  const big = await upload(ada.cookie, taskId, "big.pdf", "application/pdf", new Uint8Array(10 * 1024 * 1024 + 1).fill(0x25));
  check("oversized file is rejected 413", big.status === 413, `status=${big.status}`);

  // deleting the task must purge the R2 object (no orphan): the download URL is gone with it
  check("task delete succeeds", (await api(ada.cookie, `/api/tasks/${taskId}`, "DELETE")).status === 200);
  const gone = await fetch(`${BASE}/api/tasks/${taskId}/attachments/${id}/download`, { headers: { cookie: ada.cookie } });
  check("attachment is gone after the task is deleted", gone.status === 404, `status=${gone.status}`);
} catch (err) {
  console.error("FAIL  smoke test crashed:", err);
  failed++;
}
console.log(failed === 0 ? "\nALL ATTACHMENT SMOKE CHECKS PASSED" : `\n${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
