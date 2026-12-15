import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { Trash2 } from "lucide-react";
import { DragHandle } from "@/components/DragHandle";
import type { TaskItem } from "../hooks/useTasks";
import { dueDateStatus, formatDueDate } from "../lib/due-date";
import { PRIORITY_STYLES } from "./TaskDrawer";
import type { SubtaskProgress } from "../lib/subtasks";
import type { LabelItem } from "@/features/labels/hooks/useLabels";
import { Avatar } from "@/features/members/Avatar";
import { LabelPill } from "@/features/labels/components/LabelPill";

type Props = {
  task: TaskItem;
  onToggle: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
  onOpen?: (task: TaskItem) => void;
  progress?: SubtaskProgress;
  labels?: LabelItem[];
  assignee?: { userId: string; name: string } | null;
};

const DUE_STYLES = {
  overdue: "bg-rose-500/20 text-rose-200",
  today: "bg-amber-500/20 text-amber-200",
  upcoming: "bg-slate-800 text-slate-300",
} as const;

export function TaskCardView({
  task,
  onToggle,
  onDelete,
  onOpen,
  progress,
  labels = [],
  assignee = null,
}: Props) {
  const due = dueDateStatus(task.dueDate, task.isCompleted);
  return (
    <>
      <input
        type="checkbox"
        checked={task.isCompleted}
        onChange={() => onToggle(task)}
        aria-label={`Mark "${task.title}" ${task.isCompleted ? "incomplete" : "complete"}`}
        className="mt-0.5 h-4 w-4 shrink-0 accent-sky-500"
      />
      <div className="min-w-0 flex-1">
        {labels.length > 0 && (
          <div data-testid="card-labels" className="mb-1.5 flex flex-wrap gap-1">
            {labels.map((l) => (
              <LabelPill key={l.id} label={l} compact />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => onOpen?.(task)}
          aria-label={`Open task ${task.title}`}
          className={`block w-full text-left text-sm break-words hover:underline ${
            task.isCompleted ? "text-slate-500 line-through" : "text-slate-100"
          }`}
        >
          {task.title}
        </button>
        {(task.priority !== "medium" ||
          assignee ||
          task.dueDate ||
          task.description ||
          (progress && progress.total > 0)) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            {task.priority !== "medium" && (
              <span
                data-testid="priority-badge"
                className={`rounded px-1.5 py-0.5 font-medium ${PRIORITY_STYLES[task.priority]}`}
              >
                {task.priority}
              </span>
            )}
            {task.dueDate && (
              <span
                data-testid="due-chip"
                className={`rounded px-1.5 py-0.5 ${DUE_STYLES[due ?? "upcoming"]}`}
              >
                {formatDueDate(task.dueDate)}
              </span>
            )}
            {progress && progress.total > 0 && (
              <span
                data-testid="subtask-progress"
                title="Subtasks completed"
                className={`rounded px-1.5 py-0.5 ${
                  progress.done === progress.total
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                ☑ {progress.done}/{progress.total}
              </span>
            )}
            {assignee && (
              <span className="ml-auto">
                <Avatar userId={assignee.userId} name={assignee.name} />
              </span>
            )}
            {task.description && (
              <span title="Has a description" className="text-slate-500">
                ≡
              </span>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label={`Delete task ${task.title}`}
        onClick={() => onDelete(task)}
        className="rounded p-1 text-slate-600 opacity-0 group-hover:opacity-100 hover:bg-slate-800 hover:text-rose-400 focus:opacity-100"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </>
  );
}

const CARD_CLASS =
  "group flex items-start gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-2 shadow-sm";

/**
 * Sortable card. Pointer dragging works from anywhere on the card (the container only gets the
 * pointer listener); keyboard dragging uses the dedicated handle, which carries the dnd-kit
 * ARIA attributes, so the checkbox / title / delete controls stay individually reachable.
 */
export function TaskCard(props: Props) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.task.id, data: { type: "task", listId: props.task.listId } });

  const { onPointerDown, ...handleListeners } = (listeners ?? {}) as Record<string, unknown> & {
    onPointerDown?: React.PointerEventHandler;
  };

  return (
    <div
      ref={setNodeRef}
      data-testid="task-card"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onPointerDown={onPointerDown}
      className={`${CARD_CLASS} touch-none ${isDragging ? "opacity-40" : ""}`}
    >
      <DragHandle
        ref={setActivatorNodeRef}
        label={`Move card ${props.task.title}`}
        className="mt-0.5"
        {...attributes}
        {...(handleListeners as Record<string, never>)}
      />
      <TaskCardView {...props} />
    </div>
  );
}

/** Static copy rendered inside the DragOverlay. */
export function TaskCardOverlay({ task }: { task: TaskItem }) {
  return (
    <div className={`${CARD_CLASS} rotate-2 cursor-grabbing shadow-xl ring-1 ring-sky-500/60`}>
      <TaskCardView task={task} onToggle={() => {}} onDelete={() => {}} />
    </div>
  );
}
