import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AttachmentList } from "./AttachmentList";
import { attachmentUrl, type AttachmentItem } from "../hooks/useAttachments";
import { MAX_ATTACHMENTS_PER_TASK } from "@shared/validators/attachment";

const att = (id: string, over: Partial<AttachmentItem> = {}): AttachmentItem => ({
  id,
  taskId: "t1",
  fileName: `${id}.pdf`,
  contentType: "application/pdf",
  size: 2048,
  createdAt: new Date().toISOString(),
  uploaderId: "u1",
  uploaderName: "Ada Lovelace",
  ...over,
});

function render(items: AttachmentItem[], extra: Partial<Parameters<typeof AttachmentList>[0]> = {}) {
  return renderToStaticMarkup(
    <AttachmentList
      taskId="t1"
      attachments={items}
      currentUserId="u1"
      isWorkspaceAdmin={false}
      onUpload={() => {}}
      onDelete={() => {}}
      {...extra}
    />
  );
}

describe("AttachmentList (S22)", () => {
  it("builds task-scoped download and inline-preview URLs, encoding ids", () => {
    expect(attachmentUrl("t1", "a1")).toBe("/api/tasks/t1/attachments/a1/download");
    expect(attachmentUrl("t1", "a1", true)).toBe("/api/tasks/t1/attachments/a1/download?disposition=inline");
    expect(attachmentUrl("t/../1", "a b")).toBe("/api/tasks/t%2F..%2F1/attachments/a%20b/download");
  });

  it("shows an empty state, a loading state and the count", () => {
    expect(render([])).toContain("No files yet");
    expect(render([], { loading: true })).toContain("Loading attachments");
    const html = render([att("a"), att("b")]);
    expect(html).toContain("(2)");
    expect(html.match(/data-testid="attachment"/g)).toHaveLength(2);
  });

  it("previews images inline and shows a generic icon for other files, with size and uploader", () => {
    const html = render([
      att("pic", { fileName: "diagram.png", contentType: "image/png", size: 1536 }),
      att("doc", { fileName: "spec.pdf" }),
    ]);
    expect(html).toContain('src="/api/tasks/t1/attachments/pic/download?disposition=inline"');
    expect(html).toContain('alt="diagram.png"');
    expect(html).toContain('href="/api/tasks/t1/attachments/doc/download"');
    expect(html.match(/<img /g)).toHaveLength(1); // the PDF has no thumbnail
    expect(html).toContain("1.5 KB");
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain('target="_blank"');
    expect(html).toContain("noopener");
  });

  it("offers delete only to the uploader or a workspace admin", () => {
    const items = [att("mine", { uploaderId: "u1" }), att("theirs", { uploaderId: "u2" })];
    const member = render(items);
    expect(member).toContain('aria-label="Delete mine.pdf"');
    expect(member).not.toContain('aria-label="Delete theirs.pdf"');
    const admin = render(items, { currentUserId: "admin", isWorkspaceAdmin: true });
    expect(admin).toContain('aria-label="Delete mine.pdf"');
    expect(admin).toContain('aria-label="Delete theirs.pdf"');
    expect(render(items, { currentUserId: null })).not.toContain("Delete ");
  });

  it("disables the picker while uploading or at the per-task limit and restricts the file dialog to allowed types", () => {
    expect(render([att("a")], { uploading: true })).toContain("Uploading…");
    const full = Array.from({ length: MAX_ATTACHMENTS_PER_TASK }, (_, i) => att(`f${i}`));
    expect(render(full)).toMatch(/<button[^>]*disabled[^>]*>.*Attach/s);
    const html = render([]);
    expect(html).toContain('accept="image/png,image/jpeg');
    expect(html).not.toContain("image/svg");
    expect(html).not.toContain("text/html");
  });

  it("escapes hostile file and uploader names", () => {
    const html = render([att("x", { fileName: "<img src=x onerror=alert(1)>.png", contentType: "image/png", uploaderName: "<script>x</script>" })]);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });
});
