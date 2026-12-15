import { describe, it, expect, vi } from "vitest";
import { D1_CHUNK_BYTES, D1_DEFAULT_MAX_BYTES } from "../../lib/attachment-store";
import app from "../../index";
import { MAX_ATTACHMENTS_PER_TASK, MAX_ATTACHMENT_BYTES } from "@shared/validators/attachment";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";
import type { Bindings } from "../../types";

type Env = Parameters<typeof api>[0];

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode("%PDF-1.7\n%test");
const ORIGIN = "http://localhost:5173";

async function makeTask(env: Env, cookie: string, workspaceId: string, title = "T", boardName = "Sprint") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name: boardName });
  const boardId = board.json.board.id as string;
  const list = await api(env, cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  const task = await api(env, cookie, "/api/tasks", "POST", { boardId, listId: list.json.list.id, title });
  return { boardId, listId: list.json.list.id as string, taskId: task.json.task.id as string };
}

async function upload(
  env: Env,
  cookie: string,
  taskId: string,
  file: { name?: string; type: string; bytes: Uint8Array } | null,
  headers: Record<string, string> = {}
) {
  const form = new FormData();
  if (file) form.set("file", new File([file.bytes as unknown as ArrayBuffer], file.name ?? "file.bin", { type: file.type }));
  else form.set("other", "x");
  const res = await app.request(
    `${ORIGIN}/api/tasks/${taskId}/attachments`,
    { method: "POST", headers: { cookie, ...headers }, body: form },
    env as Bindings
  );
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const download = (env: Env, cookie: string, taskId: string, id: string, query = "") =>
  app.request(`${ORIGIN}/api/tasks/${taskId}/attachments/${id}/download${query}`, { headers: { cookie } }, env as Bindings);

const count = (d1: { sqlite: { prepare: (s: string) => { get: () => unknown } } }) =>
  (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM attachments").get() as { n: number }).n;

type Kind = "d1" | "r2";
type Setup = Awaited<ReturnType<typeof setupTwoUsers>>;

/** A view of what a backend actually holds, so the same assertions run against R2 and D1. */
function holdings(kind: Kind, { d1, r2 }: Pick<Setup, "d1" | "r2">) {
  return {
    count: () =>
      kind === "r2"
        ? r2.store.size
        : (d1.sqlite.prepare("SELECT COUNT(DISTINCT key) AS n FROM attachment_blobs").get() as { n: number }).n,
    keys: () =>
      kind === "r2"
        ? [...r2.store.keys()]
        : (d1.sqlite.prepare("SELECT DISTINCT key FROM attachment_blobs").all() as { key: string }[]).map((r) => r.key),
  };
}

describe.each(["d1", "r2"] as const)("Attachments API (S22), %s storage", (kind) => {
  const setup = () => setupTwoUsers({ storage: kind });

  it("uploads, lists, previews, downloads and deletes a file (smoke)", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const up = await upload(env, adminCookie, taskId, { name: "diagram.png", type: "image/png", bytes: PNG });
      expect(up.status).toBe(201);
      expect(up.json.attachment).toMatchObject({
        fileName: "diagram.png",
        contentType: "image/png",
        size: PNG.byteLength,
        uploaderName: "Admin User",
      });
      const id = up.json.attachment.id as string;

      const list = await api(env, adminCookie, `/api/tasks/${taskId}/attachments`);
      expect(list.json.attachments).toHaveLength(1);
      expect(list.json.attachments[0].id).toBe(id);

      const res = await download(env, adminCookie, taskId, id);
      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("content-disposition")).toContain("attachment");
      expect(res.headers.get("content-disposition")).toContain("diagram.png");

      const preview = await download(env, adminCookie, taskId, id, "?disposition=inline");
      expect(preview.headers.get("content-disposition")).toMatch(/^inline/);

      expect((await api(env, adminCookie, `/api/tasks/${taskId}/attachments/${id}`, "DELETE")).status).toBe(200);
      expect(held.count()).toBe(0);
      expect(count(d1)).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("stores objects under an id-only key scoped to workspace and task, never the user's file name", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const up = await upload(env, adminCookie, taskId, { name: "../../secret passwords.pdf", type: "application/pdf", bytes: PDF });
      expect(up.json.attachment.fileName).toBe("secret passwords.pdf");
      const [key] = held.keys();
      expect(key).toBe(`attachments/${workspaceId}/${taskId}/${up.json.attachment.id}`);
      expect(key).not.toContain("secret");
      if (kind === "r2") expect(r2.store.get(key)!.contentType).toBe("application/pdf");
    } finally {
      d1.close();
    }
  });

  it("validates the upload: missing field, empty, oversized, disallowed and spoofed types", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);

      expect((await upload(env, adminCookie, taskId, null)).status).toBe(400);
      expect((await upload(env, adminCookie, taskId, { type: "image/png", bytes: new Uint8Array(0) })).status).toBe(400);
      expect((await upload(env, adminCookie, taskId, { type: "application/pdf", bytes: new Uint8Array(MAX_ATTACHMENT_BYTES + 1).fill(0x25) })).status).toBe(413);
      // an oversized Content-Length is refused before the body is buffered
      expect((await upload(env, adminCookie, taskId, { type: "application/pdf", bytes: PDF }, { "content-length": String(MAX_ATTACHMENT_BYTES * 3) })).status).toBe(413);

      for (const type of ["image/svg+xml", "text/html", "application/x-msdownload", "application/octet-stream"]) {
        const r = await upload(env, adminCookie, taskId, { name: "x", type, bytes: new TextEncoder().encode("<svg onload=alert(1)>") });
        expect(r.status, type).toBe(415);
      }
      // declared as png, but the bytes are HTML: must not be stored (and later served) as an image
      const spoof = await upload(env, adminCookie, taskId, { name: "evil.png", type: "image/png", bytes: new TextEncoder().encode("<html><script>alert(1)</script>") });
      expect(spoof.status).toBe(415);
      expect(spoof.json.error).toMatch(/does not match/);

      expect(held.count()).toBe(0);
      expect(count(d1)).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("caps the number of attachments per task", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const adminId = (await api(env, adminCookie, "/api/me")).json.user.id as string;
      const insert = d1.sqlite.prepare(
        "INSERT INTO attachments (id, task_id, uploader_id, file_name, content_type, size, r2_key, created_at) VALUES (?,?,?,?,?,?,?,?)"
      );
      for (let i = 0; i < MAX_ATTACHMENTS_PER_TASK; i++) {
        insert.run(`a${i}`, taskId, adminId, `f${i}.pdf`, "application/pdf", 10, `k${i}`, 1);
      }
      const over = await upload(env, adminCookie, taskId, { name: "one-too-many.pdf", type: "application/pdf", bytes: PDF });
      expect(over.status).toBe(409);
      expect(held.count()).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("serves non-images only as downloads, with hardening headers", async () => {
    const { d1, env, adminCookie, workspaceId } = await setup();
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const pdf = await upload(env, adminCookie, taskId, { name: "spec.pdf", type: "application/pdf", bytes: PDF });
      const res = await download(env, adminCookie, taskId, pdf.json.attachment.id, "?disposition=inline");
      expect(res.headers.get("content-disposition")).toMatch(/^attachment/);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toContain("sandbox");
      expect(res.headers.get("cache-control")).toContain("private");

      const odd = await upload(env, adminCookie, taskId, { name: 'x"\r\nInjected: 1.txt', type: "text/plain", bytes: new TextEncoder().encode("hi") });
      expect(odd.json.attachment.fileName).toBe("x Injected: 1.txt");
      const dl = await download(env, adminCookie, taskId, odd.json.attachment.id);
      expect(dl.headers.get("content-disposition")).not.toMatch(/[\r\n]/);
      expect(dl.headers.has("injected")).toBe(false);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace access and ties downloads/deletes to the task in the URL (RISK-06 regression)", async () => {
    const { d1, env, r2, adminCookie, guestCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const a = await makeTask(env, adminCookie, workspaceId, "A", "Board A");
      const b = await makeTask(env, adminCookie, workspaceId, "B", "Board B");
      const up = await upload(env, adminCookie, a.taskId, { name: "secret.pdf", type: "application/pdf", bytes: PDF });
      const id = up.json.attachment.id as string;

      // an outsider can't list, upload, download or delete
      expect((await api(env, guestCookie, `/api/tasks/${a.taskId}/attachments`)).status).toBe(403);
      expect((await upload(env, guestCookie, a.taskId, { type: "application/pdf", bytes: PDF })).status).toBe(403);
      expect((await download(env, guestCookie, a.taskId, id)).status).toBe(403);
      expect((await api(env, guestCookie, `/api/tasks/${a.taskId}/attachments/${id}`, "DELETE")).status).toBe(403);
      expect((await api(env, "", `/api/tasks/${a.taskId}/attachments`)).status).toBe(401);

      // right attachment id, wrong task in the URL
      expect((await download(env, adminCookie, b.taskId, id)).status).toBe(404);
      expect((await api(env, adminCookie, `/api/tasks/${b.taskId}/attachments/${id}`, "DELETE")).status).toBe(404);
      expect((await download(env, adminCookie, a.taskId, "nope")).status).toBe(404);
      expect((await api(env, adminCookie, "/api/tasks/nope/attachments")).status).toBe(404);

      expect(count(d1)).toBe(1);
      expect(held.count()).toBe(1);
    } finally {
      d1.close();
    }
  });

  it("lets only the uploader or a workspace admin delete a file", async () => {
    const { d1, env, r2, adminCookie, guestCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const adminFile = (await upload(env, adminCookie, taskId, { name: "a.pdf", type: "application/pdf", bytes: PDF })).json.attachment.id as string;
      const guestFile = (await upload(env, guestCookie, taskId, { name: "g.pdf", type: "application/pdf", bytes: PDF })).json.attachment.id as string;

      // members can read and download each other's files
      expect((await download(env, guestCookie, taskId, adminFile)).status).toBe(200);
      // but a plain member cannot delete the admin's file
      expect((await api(env, guestCookie, `/api/tasks/${taskId}/attachments/${adminFile}`, "DELETE")).status).toBe(403);
      expect(held.count()).toBe(2);
      // the uploader can delete their own, and the admin can delete anyone's
      expect((await api(env, guestCookie, `/api/tasks/${taskId}/attachments/${guestFile}`, "DELETE")).status).toBe(200);
      expect((await api(env, adminCookie, `/api/tasks/${taskId}/attachments/${adminFile}`, "DELETE")).status).toBe(200);
      expect(held.count()).toBe(0);
      expect(count(d1)).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("purges the stored files when a task, list or board is deleted (no orphans)", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const keep = await makeTask(env, adminCookie, workspaceId, "Keep", "Keep board");
      await upload(env, adminCookie, keep.taskId, { name: "keep.pdf", type: "application/pdf", bytes: PDF });

      // 1) deleting a task removes its own and its subtasks' objects
      const t = await makeTask(env, adminCookie, workspaceId, "Parent", "Board 1");
      const sub = (await api(env, adminCookie, "/api/tasks", "POST", { boardId: t.boardId, listId: t.listId, title: "Sub", parentTaskId: t.taskId })).json.task.id as string;
      await upload(env, adminCookie, t.taskId, { name: "p.pdf", type: "application/pdf", bytes: PDF });
      await upload(env, adminCookie, sub, { name: "s.pdf", type: "application/pdf", bytes: PDF });
      expect(held.count()).toBe(3);
      await api(env, adminCookie, `/api/tasks/${t.taskId}`, "DELETE");
      expect(held.count()).toBe(1);

      // 2) deleting a list removes the objects of every task in it
      const l = await makeTask(env, adminCookie, workspaceId, "InList", "Board 2");
      await upload(env, adminCookie, l.taskId, { name: "l.pdf", type: "application/pdf", bytes: PDF });
      expect(held.count()).toBe(2);
      await api(env, adminCookie, `/api/lists/${l.listId}`, "DELETE");
      expect(held.count()).toBe(1);

      // 3) deleting a board removes the objects of every task on it
      const b = await makeTask(env, adminCookie, workspaceId, "OnBoard", "Board 3");
      await upload(env, adminCookie, b.taskId, { name: "b.pdf", type: "application/pdf", bytes: PDF });
      expect(held.count()).toBe(2);
      await api(env, adminCookie, `/api/boards/${b.boardId}`, "DELETE");
      expect(held.count()).toBe(1);

      // the unrelated task's file survives, and rows match objects exactly
      expect(count(d1)).toBe(1);
      expect(held.keys()[0]).toContain(keep.taskId);
    } finally {
      d1.close();
    }
  });

  it("handles storage failures: 502 on an outage with no row left behind, and compensates a failed DB insert", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setup();
    const held = holdings(kind, { d1, r2 });
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);

      // storage outage: clean error, no row
      if (kind === "r2") r2.failNextPut = true;
      else d1.sqlite.exec("ALTER TABLE attachment_blobs RENAME TO attachment_blobs_gone");
      const outage = await upload(env, adminCookie, taskId, { type: "application/pdf", bytes: PDF });
      expect(outage.status).toBe(502);
      expect(count(d1)).toBe(0);
      if (kind === "d1") d1.sqlite.exec("ALTER TABLE attachment_blobs_gone RENAME TO attachment_blobs");
      expect(held.count()).toBe(0);

      // the file is stored but the DB insert fails: the stored file must be removed again
      d1.sqlite.exec("DROP TABLE attachments");
      const form = new FormData();
      form.set("file", new File([PDF as unknown as ArrayBuffer], "a.pdf", { type: "application/pdf" }));
      const res = await Promise.resolve(
        app.request(`${ORIGIN}/api/tasks/${taskId}/attachments`, { method: "POST", headers: { cookie: adminCookie }, body: form }, env as Bindings)
      ).catch(() => ({ status: 500 }));
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect(held.count()).toBe(0);
    } finally {
      d1.close();
    }
  });

});

const same = (a: Uint8Array, b: Uint8Array) => a.byteLength === b.byteLength && Buffer.compare(a, b) === 0;
function pdfOf(n: number): Uint8Array {
  const out = new Uint8Array(n);
  out.set(PDF);
  for (let i = PDF.length; i < n; i++) out[i] = (i * 13 + 5) & 255;
  return out;
}
const storageOf = (d1: Setup["d1"], id: string) => (d1.sqlite.prepare("SELECT storage FROM attachments WHERE id = ?").get(id) as { storage: string }).storage;

describe("Attachments in D1 (the default, needs no R2)", () => {
  it("works with no R2 bucket bound at all", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const noBucket = { ...env, ATTACHMENTS: undefined } as Env;
      const { taskId } = await makeTask(noBucket, adminCookie, workspaceId);
      const up = await upload(noBucket, adminCookie, taskId, { name: "a.pdf", type: "application/pdf", bytes: PDF });
      expect(up.status).toBe(201);
      expect(storageOf(d1, up.json.attachment.id)).toBe("d1");
      const res = await download(noBucket, adminCookie, taskId, up.json.attachment.id);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PDF);
    } finally {
      d1.close();
    }
  });

  it("stores a multi-chunk file and serves it back byte for byte, with a correct Content-Length", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const big = pdfOf(2 * D1_CHUNK_BYTES + 321);
      const up = await upload(env, adminCookie, taskId, { name: "big.pdf", type: "application/pdf", bytes: big });
      expect(up.status).toBe(201);
      expect(up.json.attachment.size).toBe(big.byteLength);
      const chunks = (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM attachment_blobs").get() as { n: number }).n;
      expect(chunks).toBe(3);
      const res = await download(env, adminCookie, taskId, up.json.attachment.id);
      expect(res.headers.get("content-length")).toBe(String(big.byteLength));
      expect(same(new Uint8Array(await res.arrayBuffer()), big)).toBe(true);
    } finally {
      d1.close();
    }
  });

  it("enforces the D1 cap: a file at the cap is accepted, one byte over is refused with the limit in the message", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const ok = await upload(env, adminCookie, taskId, { name: "cap.pdf", type: "application/pdf", bytes: pdfOf(D1_DEFAULT_MAX_BYTES) });
      expect(ok.status).toBe(201);
      const over = await upload(env, adminCookie, taskId, { name: "over.pdf", type: "application/pdf", bytes: pdfOf(D1_DEFAULT_MAX_BYTES + 1) });
      expect(over.status).toBe(413);
      expect(over.json.error).toBe("Files must be 5.0 MB or smaller.");
      // the oversized Content-Length shortcut uses the backend's cap too, not the global one
      const early = await upload(env, adminCookie, taskId, { name: "x.pdf", type: "application/pdf", bytes: PDF }, { "content-length": String(D1_DEFAULT_MAX_BYTES + 200_000) });
      expect(early.status).toBe(413);
    } finally {
      d1.close();
    }
  });

  it("honours a lower ATTACHMENT_MAX_BYTES", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const small = { ...env, ATTACHMENT_MAX_BYTES: "100" } as Env;
      const { taskId } = await makeTask(small, adminCookie, workspaceId);
      expect((await upload(small, adminCookie, taskId, { type: "application/pdf", bytes: pdfOf(100) })).status).toBe(201);
      expect((await upload(small, adminCookie, taskId, { type: "application/pdf", bytes: pdfOf(101) })).status).toBe(413);
    } finally {
      d1.close();
    }
  });
});

describe("Choosing the backend (ATTACHMENT_STORAGE)", () => {
  it("r2 selected without a bucket answers 503 and stores nothing", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers({ storage: "r2" });
    try {
      const noBucket = { ...env, ATTACHMENTS: undefined } as Env;
      const { taskId } = await makeTask(noBucket, adminCookie, workspaceId);
      const res = await upload(noBucket, adminCookie, taskId, { type: "application/pdf", bytes: PDF });
      expect(res.status).toBe(503);
      expect(count(d1)).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("an unknown value falls back to D1", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const odd = { ...env, ATTACHMENT_STORAGE: "ftp" } as Env;
      const { taskId } = await makeTask(odd, adminCookie, workspaceId);
      const up = await upload(odd, adminCookie, taskId, { type: "application/pdf", bytes: PDF });
      expect(storageOf(d1, up.json.attachment.id)).toBe("d1");
    } finally {
      d1.close();
    }
  });

  it("switching backends never strands files: each file is served and deleted by the backend that holds it", async () => {
    const { d1, env, r2, adminCookie, workspaceId } = await setupTwoUsers({ storage: "d1" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      const inD1 = (await upload(env, adminCookie, taskId, { name: "old.pdf", type: "application/pdf", bytes: PDF })).json.attachment.id as string;

      // the deployment is switched to R2: the new upload goes there, the old file is still served from D1
      const toR2 = { ...env, ATTACHMENT_STORAGE: "r2" } as Env;
      const inR2 = (await upload(toR2, adminCookie, taskId, { name: "new.pdf", type: "application/pdf", bytes: PDF })).json.attachment.id as string;
      expect([storageOf(d1, inD1), storageOf(d1, inR2)]).toEqual(["d1", "r2"]);
      expect(r2.store.size).toBe(1);
      expect(new Uint8Array(await (await download(toR2, adminCookie, taskId, inD1)).arrayBuffer())).toEqual(PDF);
      expect(new Uint8Array(await (await download(toR2, adminCookie, taskId, inR2)).arrayBuffer())).toEqual(PDF);

      // and back to D1 with no bucket: the D1 file is fine, the R2 file reports storage unavailable (503), not a crash
      const backToD1 = { ...env, ATTACHMENTS: undefined } as Env;
      expect((await download(backToD1, adminCookie, taskId, inD1)).status).toBe(200);
      expect((await download(backToD1, adminCookie, taskId, inR2)).status).toBe(503);

      // deleting the whole task purges each file from its own backend
      await api(toR2, adminCookie, `/api/tasks/${taskId}`, "DELETE");
      expect(r2.store.size).toBe(0);
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM attachment_blobs").get() as { n: number }).n).toBe(0);
      expect(count(d1)).toBe(0);
    } finally {
      spy.mockRestore();
      d1.close();
    }
  });

  it("when the R2 bucket is no longer bound, deleting a task still purges its D1 files and reports the R2 ones as orphaned", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers({ storage: "r2" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const { taskId } = await makeTask(env, adminCookie, workspaceId);
      await upload(env, adminCookie, taskId, { type: "application/pdf", bytes: PDF }); // r2
      const d1Env = { ...env, ATTACHMENT_STORAGE: "d1", ATTACHMENTS: undefined } as Env;
      await upload(d1Env, adminCookie, taskId, { type: "application/pdf", bytes: PDF }); // d1
      await api(d1Env, adminCookie, `/api/tasks/${taskId}`, "DELETE");
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM attachment_blobs").get() as { n: number }).n).toBe(0);
      expect(spy).toHaveBeenCalledWith("Storage backend unavailable; files orphaned", { kind: "r2", count: 1 });
    } finally {
      spy.mockRestore();
      d1.close();
    }
  });
});
