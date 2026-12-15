import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripHorizontal, Trash2 } from "lucide-react";
import { EditableListTitle } from "./EditableListTitle";
import { TaskCard } from "@/features/tasks/components/TaskCard";
import { TaskComposer } from "@/features/tasks/components/TaskComposer";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";
import type { SubtaskProgress } from "@/features/tasks/lib/subtasks";
import type { LabelItem } from "@/features/labels/hooks/useLabels";

export const LIST_DROP_PREFIX = "list:";
export const COLUMN_PREFIX = "col:";

type Props = {
  list: { id: string; title: string };
  tasks: TaskItem[];
  onRename: (title: string) => void;
  onDelete: () => void;
  onAddTask: (title: string) => void;
  onToggleTask: (task: TaskItem) => void;
  onDeleteTask: (task: TaskItem) => void;
  onOpenTask: (task: TaskItem) => void;
  getProgress: (taskId: string) => SubtaskProgress;
  getLabels: (task: TaskItem) => LabelItem[];
  getAssignee: (task: TaskItem) => { userId: string; name: string } | null;
  /** True when a filter is active, so an empty column explains itself. */
  filtered?: boolean;
};

export function ListColumn({
  list,
  tasks,
  onRename,
  onDelete,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onOpenTask,
  getProgress,
  getLabels,
  getAssignee,
  filtered = false,
}: Props) {
  const { setNodeRef, isOver } = useDroppable({
    id: `${LIST_DROP_PREFIX}${list.id}`,
    data: { type: "task-drop", listId: list.id },
  });
  const sortable = useSortable({
    id: `${COLUMN_PREFIX}${list.id}`,
    data: { type: "list", listId: list.id },
  });

  return (
    <div
      ref={sortable.setNodeRef}
      data-testid="list-column"
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={`w-72 shrink-0 rounded-xl border bg-slate-900/70 p-3 ${
        isOver ? "border-sky-500/60" : "border-slate-800"
      } ${sortable.isDragging ? "opacity-40" : ""}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          ref={sortable.setActivatorNodeRef}
          aria-label={`Reorder list ${list.title}`}
          className="cursor-grab touch-none rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          {...sortable.attributes}
          {...sortable.listeners}
        >
          <GripHorizontal className="h-4 w-4" />
        </button>
        <EditableListTitle title={list.title} onSave={onRename} />
        <button
          type="button"
          aria-label={`Delete list ${list.title}`}
          onClick={onDelete}
          className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div ref={setNodeRef} className="min-h-8 space-y-2">
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onToggle={onToggleTask}
              onDelete={onDeleteTask}
              onOpen={onOpenTask}
              progress={getProgress(task.id)}
              labels={getLabels(task)}
              assignee={getAssignee(task)}
            />
          ))}
        </SortableContext>
      </div>
      {filtered && tasks.length === 0 && (
        <p className="mt-1 text-xs text-slate-500">No matching cards</p>
      )}
      <TaskComposer onAdd={onAddTask} />
    </div>
  );
}
