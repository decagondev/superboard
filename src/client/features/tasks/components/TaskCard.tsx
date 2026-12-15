import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { Trash2 } from "lucide-react";
import type { TaskItem } from "../hooks/useTasks";

type Props = {
  task: TaskItem;
  onToggle: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
};

export function TaskCardView({
  task,
  onToggle,
  onDelete,
}: Props) {
  return (
    <>
      <input
        type="checkbox"
        checked={task.isCompleted}
        onChange={() => onToggle(task)}
        aria-label={`Mark "${task.title}" ${task.isCompleted ? "incomplete" : "complete"}`}
        className="mt-0.5 h-4 w-4 shrink-0 accent-sky-500"
      />
      <span
        className={`flex-1 text-sm break-words ${
          task.isCompleted ? "text-slate-500 line-through" : "text-slate-100"
        }`}
      >
        {task.title}
      </span>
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
  "group flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950 p-2.5 shadow-sm";

/** Sortable card: draggable by pointer anywhere, by keyboard when the card itself is focused. */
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

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      data-testid="task-card"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${CARD_CLASS} cursor-grab touch-none ${isDragging ? "opacity-40" : ""}`}
      {...attributes}
      {...listeners}
    >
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
