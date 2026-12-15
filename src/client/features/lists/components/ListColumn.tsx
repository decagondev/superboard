import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Trash2 } from "lucide-react";
import { EditableListTitle } from "./EditableListTitle";
import { TaskCard } from "@/features/tasks/components/TaskCard";
import { TaskComposer } from "@/features/tasks/components/TaskComposer";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";

export const LIST_DROP_PREFIX = "list:";

type Props = {
  list: { id: string; title: string };
  tasks: TaskItem[];
  onRename: (title: string) => void;
  onDelete: () => void;
  onAddTask: (title: string) => void;
  onToggleTask: (task: TaskItem) => void;
  onDeleteTask: (task: TaskItem) => void;
};

export function ListColumn({
  list,
  tasks,
  onRename,
  onDelete,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}: Props) {
  const { setNodeRef, isOver } = useDroppable({
    id: `${LIST_DROP_PREFIX}${list.id}`,
    data: { type: "list", listId: list.id },
  });

  return (
    <div
      data-testid="list-column"
      className={`w-72 shrink-0 rounded-xl border bg-slate-900/70 p-3 ${
        isOver ? "border-sky-500/60" : "border-slate-800"
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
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
            <TaskCard key={task.id} task={task} onToggle={onToggleTask} onDelete={onDeleteTask} />
          ))}
        </SortableContext>
      </div>
      <TaskComposer onAdd={onAddTask} />
    </div>
  );
}
