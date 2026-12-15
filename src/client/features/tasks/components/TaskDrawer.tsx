import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/lib/focus-trap";
import { Markdown } from "@/components/Markdown";
import { TASK_PRIORITIES } from "@shared/validators/board";
import { dueDateInputValue } from "../lib/due-date";
import type { TaskItem, TaskPatch } from "../hooks/useTasks";
import { Avatar } from "@/features/members/Avatar";
import { AttachmentsSection } from "@/features/attachments/components/AttachmentsSection";
import { CommentThread } from "@/features/comments/components/CommentThread";
import {
  useAddComment,
  useComments,
  useDeleteComment,
} from "@/features/comments/hooks/useComments";
import { LabelPicker } from "@/features/labels/components/LabelPicker";
import type { LabelItem } from "@/features/labels/hooks/useLabels";

export const PRIORITY_STYLES: Record<TaskItem["priority"], string> = {
  low: "bg-slate-700/60 text-slate-200",
  medium: "bg-sky-500/20 text-sky-200",
  high: "bg-amber-500/20 text-amber-200",
  urgent: "bg-rose-500/25 text-rose-200",
};

type Props = {
  task: TaskItem;
  listTitle?: string;
  onClose: () => void;
  onUpdate: (patch: TaskPatch) => void;
  subtasks: TaskItem[];
  onAddSubtask: (title: string) => void;
  onToggleSubtask: (task: TaskItem) => void;
  onDeleteSubtask: (task: TaskItem) => void;
  labels: LabelItem[];
  onToggleLabel: (labelId: string) => void;
  onCreateLabel: (input: { name: string; color: string }) => Promise<unknown>;
  onUpdateLabel: (input: { labelId: string; name?: string; color?: string }) => void;
  onDeleteLabel: (labelId: string) => void;
  members: Array<{ userId: string; name: string; email: string }>;
  currentUserId: string | null;
  isWorkspaceAdmin: boolean;
};

/** URL-synced slide-over. Each field saves on commit (blur / change) via an optimistic PATCH. */
export function TaskDrawer({
  task,
  listTitle,
  onClose,
  onUpdate,
  subtasks,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  labels,
  onToggleLabel,
  onCreateLabel,
  onUpdateLabel,
  onDeleteLabel,
  members,
  currentUserId,
  isWorkspaceAdmin,
}: Props) {
  const [newSubtask, setNewSubtask] = useState("");
  const done = subtasks.filter((s) => s.isCompleted).length;
  const { data: commentsData, isLoading: commentsLoading } = useComments(task.id);
  const addComment = useAddComment(task.id);
  const deleteComment = useDeleteComment(task.id);

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [tab, setTab] = useState<"write" | "preview">("write");

  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // another layer (e.g. the command palette) may already have handled this Escape
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function commitTitle() {
    const next = title.trim();
    if (!next) {
      setTitle(task.title);
    } else if (next !== task.title) {
      onUpdate({ title: next });
    }
  }

  function commitDescription() {
    if (description !== (task.description ?? "")) {
      onUpdate({ description });
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Close task details"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/50"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        className="relative flex outline-none h-full w-full max-w-md flex-col gap-4 overflow-y-auto border-l border-slate-800 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {listTitle && (
              <p className="mb-1 text-[11px] tracking-wider text-slate-500 uppercase">
                List · {listTitle}
              </p>
            )}
            <input
              value={title}
              maxLength={200}
              aria-label="Task title"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-lg font-semibold text-slate-100 outline-none hover:border-slate-700 focus:border-sky-500"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-xs text-slate-400">
            Priority
            <select
              value={task.priority}
              onChange={(e) => onUpdate({ priority: e.target.value as TaskItem["priority"] })}
              className={`rounded-lg border border-slate-700 px-2 py-1.5 text-sm outline-none focus:border-sky-500 ${PRIORITY_STYLES[task.priority]}`}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p} className="bg-slate-900 text-slate-100">
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-400">
            Due date
            <div className="flex gap-1">
              <input
                type="date"
                value={dueDateInputValue(task.dueDate)}
                onChange={(e) => onUpdate({ dueDate: e.target.value || null })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500"
              />
              {task.dueDate && (
                <button
                  type="button"
                  aria-label="Clear due date"
                  onClick={() => onUpdate({ dueDate: null })}
                  className="rounded-lg border border-slate-700 px-2 text-slate-400 hover:text-white"
                >
                  ×
                </button>
              )}
            </div>
          </label>
        </div>

        <label className="flex flex-col gap-1 text-xs text-slate-400">
          Assignee
          <div className="flex items-center gap-2">
            {task.assigneeId && (
              <Avatar
                userId={task.assigneeId}
                name={members.find((m) => m.userId === task.assigneeId)?.name ?? "Unknown member"}
                size="md"
              />
            )}
            <select
              value={task.assigneeId ?? ""}
              onChange={(e) => onUpdate({ assigneeId: e.target.value || null })}
              aria-label="Assignee"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="">Unassigned</option>
              {task.assigneeId && !members.some((m) => m.userId === task.assigneeId) && (
                <option value={task.assigneeId}>Unknown member</option>
              )}
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} ({m.email})
                </option>
              ))}
            </select>
          </div>
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={task.isCompleted}
            onChange={(e) => onUpdate({ isCompleted: e.target.checked })}
            className="h-4 w-4 accent-sky-500"
          />
          Completed
        </label>

        <LabelPicker
          labels={labels}
          selectedIds={task.labelIds}
          onToggle={onToggleLabel}
          onCreate={onCreateLabel}
          onUpdate={onUpdateLabel}
          onDelete={onDeleteLabel}
        />

        <section aria-label="Subtasks" data-testid="subtasks">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span>Subtasks</span>
            {subtasks.length > 0 && (
              <span data-testid="subtask-count">
                {done}/{subtasks.length}
              </span>
            )}
          </div>
          {subtasks.length > 0 && (
            <div
              className="mb-2 h-1.5 overflow-hidden rounded bg-slate-800"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={subtasks.length}
              aria-valuenow={done}
            >
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${(done / subtasks.length) * 100}%` }}
              />
            </div>
          )}
          <ul className="space-y-1">
            {subtasks.map((s) => (
              <li key={s.id} className="group flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={s.isCompleted}
                  onChange={() => onToggleSubtask(s)}
                  aria-label={`Mark subtask "${s.title}" ${s.isCompleted ? "incomplete" : "complete"}`}
                  className="h-4 w-4 accent-sky-500"
                />
                <span
                  className={`flex-1 break-words ${
                    s.isCompleted ? "text-slate-500 line-through" : "text-slate-200"
                  }`}
                >
                  {s.title}
                </span>
                <button
                  type="button"
                  aria-label={`Delete subtask ${s.title}`}
                  onClick={() => onDeleteSubtask(s)}
                  className="rounded px-1 text-slate-600 opacity-0 group-hover:opacity-100 hover:text-rose-400 focus:opacity-100"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <input
            value={newSubtask}
            onChange={(e) => setNewSubtask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const t = newSubtask.trim();
              if (!t) return;
              onAddSubtask(t);
              setNewSubtask("");
            }}
            maxLength={200}
            placeholder="Add a subtask…"
            aria-label="New subtask title"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
          />
        </section>

        <div className="flex flex-1 flex-col">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">Description (markdown)</span>
            <div className="flex rounded-lg border border-slate-700 text-xs" role="tablist">
              {(["write", "preview"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={`px-2.5 py-1 capitalize ${
                    tab === t ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          {tab === "write" ? (
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={commitDescription}
              maxLength={10000}
              aria-label="Task description"
              placeholder="Add a more detailed description… (markdown supported)"
              className="min-h-48 flex-1 resize-y rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-sm text-slate-100 outline-none focus:border-sky-500"
            />
          ) : (
            <div
              data-testid="description-preview"
              className="min-h-48 flex-1 rounded-lg border border-slate-800 bg-slate-950 p-3"
            >
              {description.trim() ? (
                <Markdown>{description}</Markdown>
              ) : (
                <p className="text-sm text-slate-500">Nothing to preview.</p>
              )}
            </div>
          )}
        </div>

        <AttachmentsSection
          taskId={task.id}
          currentUserId={currentUserId}
          isWorkspaceAdmin={isWorkspaceAdmin}
        />

        <CommentThread
          comments={commentsData?.comments ?? []}
          currentUserId={currentUserId}
          loading={commentsLoading}
          posting={addComment.isPending}
          onAdd={(body) => addComment.mutateAsync(body).catch(() => undefined)}
          onDelete={(id) => deleteComment.mutate(id)}
        />
      </div>
    </div>
  );
}
