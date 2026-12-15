import { useState, type FormEvent } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useCreateList, useDeleteList, useLists, useRenameList } from "../hooks/useLists";
import { EditableListTitle } from "./EditableListTitle";
import { TaskCard } from "@/features/tasks/components/TaskCard";
import { TaskComposer } from "@/features/tasks/components/TaskComposer";
import {
  buildNewTask,
  useCreateTask,
  useDeleteTask,
  useTasks,
  useToggleTask,
} from "@/features/tasks/hooks/useTasks";

type Props = {
  boardId: string;
  boardName: string;
  boardColor: string;
  onBack: () => void;
};

export function BoardView({ boardId, boardName, boardColor, onBack }: Props) {
  const { data, isLoading } = useLists(boardId);
  const createList = useCreateList(boardId);
  const renameList = useRenameList(boardId);
  const deleteList = useDeleteList(boardId);
  const { data: tasksData } = useTasks(boardId);
  const createTask = useCreateTask(boardId);
  const toggleTask = useToggleTask(boardId);
  const deleteTask = useDeleteTask(boardId);
  const [title, setTitle] = useState("");

  const lists = data?.lists ?? [];
  const allTasks = tasksData?.tasks ?? [];

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await createList.mutateAsync(trimmed);
    setTitle("");
  }

  return (
    <section aria-label={`Board ${boardName}`}>
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Boards
        </button>
        <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: boardColor }} />
        <h3 className="text-lg font-semibold text-slate-100">{boardName}</h3>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-400">Loading lists...</p>
      ) : (
        <div className="flex items-start gap-4 overflow-x-auto pb-4">
          {lists.map((list) => (
            <div
              key={list.id}
              data-testid="list-column"
              className="w-72 shrink-0 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <EditableListTitle
                  title={list.title}
                  onSave={(next) => renameList.mutate({ listId: list.id, title: next })}
                />
                <button
                  type="button"
                  aria-label={`Delete list ${list.title}`}
                  onClick={() => deleteList.mutate(list.id)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2">
                {allTasks
                  .filter((t) => t.listId === list.id)
                  .sort((a, b) => a.position - b.position)
                  .map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onToggle={(t) =>
                        toggleTask.mutate({ taskId: t.id, isCompleted: !t.isCompleted })
                      }
                      onDelete={(t) => deleteTask.mutate(t.id)}
                    />
                  ))}
              </div>
              <TaskComposer
                onAdd={(cardTitle) =>
                  createTask.mutate(buildNewTask(boardId, list.id, cardTitle, allTasks))
                }
              />
            </div>
          ))}

          <form
            onSubmit={handleAdd}
            className="w-72 shrink-0 rounded-xl border border-dashed border-slate-700 p-3"
          >
            {lists.length === 0 && (
              <p className="mb-2 text-sm text-slate-300">
                This board is empty. Add your first list to get started.
              </p>
            )}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a list..."
              maxLength={100}
              aria-label="New list title"
              className="mb-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={createList.isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              Add list
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
