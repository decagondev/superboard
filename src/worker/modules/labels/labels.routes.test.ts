import { describe, it, expect } from "vitest";
import {
  createLabelSchema,
  setTaskLabelsSchema,
  updateLabelSchema,
} from "@shared/validators/label";
import { addGuestAsMember, api, setupTwoUsers } from "../../test-utils/api";

type Env = Parameters<typeof api>[0];

describe("Label validators (S15 unit)", () => {
  it("trims names, validates hex colors and bounds", () => {
    expect(createLabelSchema.safeParse({ boardId: "b", name: "  Bug " }).data).toMatchObject({
      name: "Bug",
      color: "#3b82f6",
    });
    expect(createLabelSchema.safeParse({ boardId: "b", name: "" }).success).toBe(false);
    expect(createLabelSchema.safeParse({ boardId: "b", name: "x".repeat(31) }).success).toBe(false);
    expect(createLabelSchema.safeParse({ boardId: "b", name: "x", color: "red" }).success).toBe(false);
    expect(updateLabelSchema.safeParse({}).success).toBe(false);
    expect(setTaskLabelsSchema.safeParse({ labelIds: [] }).success).toBe(true);
    expect(setTaskLabelsSchema.safeParse({ labelIds: [""] }).success).toBe(false);
    expect(setTaskLabelsSchema.safeParse({ labelIds: Array(51).fill("a") }).success).toBe(false);
  });
});

async function makeBoard(env: Env, cookie: string, workspaceId: string, name = "Sprint") {
  const board = await api(env, cookie, "/api/boards", "POST", { workspaceId, name });
  const boardId = board.json.board.id as string;
  const list = await api(env, cookie, "/api/lists", "POST", { boardId, title: "To Do" });
  return { boardId, listId: list.json.list.id as string };
}

const mkLabel = async (env: Env, cookie: string, boardId: string, name: string, color?: string) =>
  api(env, cookie, "/api/labels", "POST", { boardId, name, ...(color ? { color } : {}) });

describe("Labels API (S15)", () => {
  it("supports board-scoped CRUD (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId } = await makeBoard(env, adminCookie, workspaceId);
      const bug = await mkLabel(env, adminCookie, boardId, "Bug", "#ef4444");
      expect(bug.status).toBe(201);
      expect(bug.json.label).toMatchObject({ name: "Bug", color: "#ef4444", boardId });
      const feat = await mkLabel(env, adminCookie, boardId, "Feature");
      expect(feat.json.label.color).toBe("#3b82f6");

      const list = await api(env, adminCookie, `/api/labels?boardId=${boardId}`);
      expect(list.json.labels.map((l: { name: string }) => l.name)).toEqual(["Bug", "Feature"]);

      const upd = await api(env, adminCookie, `/api/labels/${bug.json.label.id}`, "PATCH", { name: "Defect", color: "#8b5cf6" });
      expect(upd.json.label).toMatchObject({ name: "Defect", color: "#8b5cf6" });

      expect((await api(env, adminCookie, `/api/labels/${bug.json.label.id}`, "DELETE")).status).toBe(200);
      const after = await api(env, adminCookie, `/api/labels?boardId=${boardId}`);
      expect(after.json.labels).toHaveLength(1);
    } finally {
      d1.close();
    }
  });

  it("validates input, enforces case-insensitive unique names per board and 404s unknown ids", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const a = await makeBoard(env, adminCookie, workspaceId, "A");
      const b = await makeBoard(env, adminCookie, workspaceId, "B");
      await mkLabel(env, adminCookie, a.boardId, "Bug");
      expect((await mkLabel(env, adminCookie, a.boardId, "bug")).status).toBe(409);
      // same name on a different board is fine
      expect((await mkLabel(env, adminCookie, b.boardId, "Bug")).status).toBe(201);

      const other = await mkLabel(env, adminCookie, a.boardId, "Other");
      expect((await api(env, adminCookie, `/api/labels/${other.json.label.id}`, "PATCH", { name: "BUG" })).status).toBe(409);
      // renaming to its own name (different case) is allowed
      expect((await api(env, adminCookie, `/api/labels/${other.json.label.id}`, "PATCH", { name: "OTHER" })).status).toBe(200);

      expect((await mkLabel(env, adminCookie, a.boardId, "x", "nope")).status).toBe(400);
      expect((await api(env, adminCookie, `/api/labels/${other.json.label.id}`, "PATCH", {})).status).toBe(400);
      expect((await api(env, adminCookie, "/api/labels")).status).toBe(400);
      expect((await mkLabel(env, adminCookie, "nope", "x")).status).toBe(404);
      expect((await api(env, adminCookie, "/api/labels/nope", "DELETE")).status).toBe(404);
      expect((await api(env, "", `/api/labels?boardId=${a.boardId}`)).status).toBe(401);
    } finally {
      d1.close();
    }
  });

  it("blocks cross-workspace label access (RISK-06 regression)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId } = await makeBoard(env, adminCookie, workspaceId);
      const label = (await mkLabel(env, adminCookie, boardId, "Secret")).json.label.id as string;

      expect((await api(env, guestCookie, `/api/labels?boardId=${boardId}`)).status).toBe(403);
      expect((await mkLabel(env, guestCookie, boardId, "Hijack")).status).toBe(403);
      expect((await api(env, guestCookie, `/api/labels/${label}`, "PATCH", { name: "Pwned" })).status).toBe(403);
      expect((await api(env, guestCookie, `/api/labels/${label}`, "DELETE")).status).toBe(403);
      const row = d1.sqlite.prepare("SELECT name FROM labels WHERE id = ?").get(label) as { name: string };
      expect(row.name).toBe("Secret");
    } finally {
      d1.close();
    }
  });

  it("lets members manage labels; deleting a label or board cascades its assignments", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      await addGuestAsMember(env, adminCookie, guestCookie, workspaceId, "member");
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      const l1 = (await mkLabel(env, guestCookie, boardId, "By member")).json.label.id as string;
      const l2 = (await mkLabel(env, adminCookie, boardId, "Other")).json.label.id as string;
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T" })).json.task.id as string;
      await api(env, guestCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [l1, l2] });

      const count = () =>
        (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM task_labels").get() as { n: number }).n;
      expect(count()).toBe(2);
      await api(env, guestCookie, `/api/labels/${l1}`, "DELETE");
      expect(count()).toBe(1);

      await api(env, adminCookie, `/api/boards/${boardId}`, "DELETE");
      expect(count()).toBe(0);
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM labels").get() as { n: number }).n).toBe(0);
    } finally {
      d1.close();
    }
  });
});

describe("Task label assignment (S15)", () => {
  it("assigns multiple labels, replaces the set, and returns labelIds on the board task list (smoke)", async () => {
    const { d1, env, adminCookie, workspaceId } = await setupTwoUsers();
    try {
      const { boardId, listId } = await makeBoard(env, adminCookie, workspaceId);
      const a = (await mkLabel(env, adminCookie, boardId, "A")).json.label.id as string;
      const b = (await mkLabel(env, adminCookie, boardId, "B")).json.label.id as string;
      const c = (await mkLabel(env, adminCookie, boardId, "C")).json.label.id as string;
      const t1 = (await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T1" })).json.task.id as string;
      await api(env, adminCookie, "/api/tasks", "POST", { boardId, listId, title: "T2" });

      const set = await api(env, adminCookie, `/api/tasks/${t1}/labels`, "PUT", { labelIds: [a, b, a] });
      expect(set.status).toBe(200);
      expect(set.json.labelIds).toEqual([a, b].sort());

      let tasks = (await api(env, adminCookie, `/api/tasks?boardId=${boardId}`)).json.tasks;
      expect(tasks.find((t: { title: string }) => t.title === "T1").labelIds).toEqual([a, b].sort());
      expect(tasks.find((t: { title: string }) => t.title === "T2").labelIds).toEqual([]);

      // replace-set semantics: B stays, A removed, C added
      await api(env, adminCookie, `/api/tasks/${t1}/labels`, "PUT", { labelIds: [b, c] });
      tasks = (await api(env, adminCookie, `/api/tasks?boardId=${boardId}`)).json.tasks;
      expect(tasks.find((t: { title: string }) => t.title === "T1").labelIds).toEqual([b, c].sort());

      // empty array unassigns everything
      await api(env, adminCookie, `/api/tasks/${t1}/labels`, "PUT", { labelIds: [] });
      tasks = (await api(env, adminCookie, `/api/tasks?boardId=${boardId}`)).json.tasks;
      expect(tasks.find((t: { title: string }) => t.title === "T1").labelIds).toEqual([]);

      // deleting a task removes its assignments
      await api(env, adminCookie, `/api/tasks/${t1}/labels`, "PUT", { labelIds: [a] });
      await api(env, adminCookie, `/api/tasks/${t1}`, "DELETE");
      expect((d1.sqlite.prepare("SELECT COUNT(*) AS n FROM task_labels").get() as { n: number }).n).toBe(0);
    } finally {
      d1.close();
    }
  });

  it("refuses labels from another board or tenant and leaves the old set intact (BUG-003 class)", async () => {
    const { d1, env, adminCookie, guestCookie, workspaceId } = await setupTwoUsers();
    try {
      const mine = await makeBoard(env, adminCookie, workspaceId, "Mine");
      const sibling = await makeBoard(env, adminCookie, workspaceId, "Sibling");
      const guestWs = (await api(env, guestCookie, "/api/workspaces")).json.workspaces[0].id as string;
      const theirs = await makeBoard(env, guestCookie, guestWs, "Theirs");

      const ok = (await mkLabel(env, adminCookie, mine.boardId, "Ok")).json.label.id as string;
      const sib = (await mkLabel(env, adminCookie, sibling.boardId, "Sibling")).json.label.id as string;
      const foreign = (await mkLabel(env, guestCookie, theirs.boardId, "Foreign")).json.label.id as string;
      const task = (await api(env, adminCookie, "/api/tasks", "POST", { boardId: mine.boardId, listId: mine.listId, title: "T" })).json.task.id as string;
      await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [ok] });

      expect((await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [ok, sib] })).status).toBe(404);
      expect((await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [foreign] })).status).toBe(404);
      expect((await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: ["nope"] })).status).toBe(404);

      const rows = d1.sqlite.prepare("SELECT label_id FROM task_labels").all() as Array<{ label_id: string }>;
      expect(rows.map((r) => r.label_id)).toEqual([ok]);

      // a different tenant cannot label this task at all, even with their own label
      expect((await api(env, guestCookie, `/api/tasks/${task}/labels`, "PUT", { labelIds: [foreign] })).status).toBe(403);
      expect((await api(env, adminCookie, "/api/tasks/nope/labels", "PUT", { labelIds: [] })).status).toBe(404);
      expect((await api(env, adminCookie, `/api/tasks/${task}/labels`, "PUT", {})).status).toBe(400);
    } finally {
      d1.close();
    }
  });
});
