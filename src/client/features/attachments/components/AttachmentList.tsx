import { useRef, useState, type DragEvent } from "react";
import { Download, FileText, Paperclip, Trash2 } from "lucide-react";
import { formatRelativeTime } from "@/lib/relative-time";
import {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_ATTACHMENTS_PER_TASK,
  checkAttachment,
  formatBytes,
  isImageType,
} from "@shared/validators/attachment";
import { attachmentUrl, type AttachmentItem } from "../hooks/useAttachments";

type Props = {
  taskId: string;
  attachments: AttachmentItem[];
  currentUserId: string | null;
  isWorkspaceAdmin: boolean;
  loading?: boolean;
  uploading?: boolean;
  onUpload: (files: File[]) => void;
  onDelete: (attachmentId: string) => void;
  /** Surfaces client-side validation failures (size / type) before any request is made. */
  onRejected?: (fileName: string, message: string) => void;
};

/** Presentational attachment list + picker. The server re-validates everything. */
export function AttachmentList({
  taskId,
  attachments,
  currentUserId,
  isWorkspaceAdmin,
  loading,
  uploading,
  onUpload,
  onDelete,
  onRejected,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function accept(files: FileList | File[]) {
    const ok: File[] = [];
    for (const file of Array.from(files)) {
      const check = checkAttachment({ size: file.size, type: file.type });
      if (check.ok) ok.push(file);
      else onRejected?.(file.name, check.message);
    }
    const room = MAX_ATTACHMENTS_PER_TASK - attachments.length;
    if (ok.length > room) {
      onRejected?.("Upload", `A task can have at most ${MAX_ATTACHMENTS_PER_TASK} attachments.`);
    }
    if (room > 0 && ok.length > 0) onUpload(ok.slice(0, room));
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) accept(e.dataTransfer.files);
  }

  return (
    <section
      aria-label="Attachments"
      data-testid="attachments"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-lg ${dragging ? "ring-2 ring-sky-500/60" : ""}`}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>
          Attachments
          {attachments.length > 0 && <span className="ml-1 text-slate-500">({attachments.length})</span>}
        </span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || attachments.length >= MAX_ATTACHMENTS_PER_TASK}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-800 hover:text-white disabled:opacity-50"
        >
          <Paperclip className="h-3.5 w-3.5" />
          {uploading ? "Uploading…" : "Attach"}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          data-testid="attachment-input"
          accept={ALLOWED_ATTACHMENT_TYPES.join(",")}
          onChange={(e) => {
            if (e.target.files) accept(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading attachments…</p>
      ) : attachments.length === 0 ? (
        <p className="text-xs text-slate-500">No files yet. Attach one or drop it here.</p>
      ) : (
        <ul className="space-y-1.5">
          {attachments.map((a) => {
            const canDelete = a.uploaderId === currentUserId || isWorkspaceAdmin;
            return (
              <li
                key={a.id}
                data-testid="attachment"
                className="group flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950 p-2"
              >
                {isImageType(a.contentType) ? (
                  <a
                    href={attachmentUrl(taskId, a.id, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Preview ${a.fileName}`}
                    className="shrink-0"
                  >
                    <img
                      src={attachmentUrl(taskId, a.id, true)}
                      alt={a.fileName}
                      loading="lazy"
                      className="h-10 w-10 rounded object-cover"
                    />
                  </a>
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-slate-800 text-slate-400">
                    <FileText className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <a
                    href={attachmentUrl(taskId, a.id)}
                    className="block truncate text-sm text-slate-100 hover:underline"
                    title={a.fileName}
                  >
                    {a.fileName}
                  </a>
                  <p className="truncate text-[11px] text-slate-500">
                    {formatBytes(a.size)} · {a.uploaderName} · {formatRelativeTime(a.createdAt)}
                  </p>
                </div>
                <a
                  href={attachmentUrl(taskId, a.id)}
                  aria-label={`Download ${a.fileName}`}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-white"
                >
                  <Download className="h-4 w-4" />
                </a>
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Delete ${a.fileName}`}
                    onClick={() => onDelete(a.id)}
                    className="rounded p-1 text-slate-600 opacity-0 group-hover:opacity-100 hover:bg-slate-800 hover:text-rose-400 focus:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
