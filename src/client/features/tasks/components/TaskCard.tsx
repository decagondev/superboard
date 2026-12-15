import { Trash2 } from "lucide-react";
import type { TaskItem } from "../hooks/useTasks";

type Props = {
  task: TaskItem;
  onToggle: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
};

export function TaskCard({ task, onToggle, onDelete }: Props) {
  return (
    <div
      data-testid="task-card"
      className="group flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950 p-2.5 shadow-sm"
    >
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
    </div>
  );
}
