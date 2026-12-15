import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { LabelPill } from "@/features/labels/components/LabelPill";
import type { LabelItem } from "@/features/labels/hooks/useLabels";
import { Avatar } from "@/features/members/Avatar";
import { TaskComposer } from "@/features/tasks/components/TaskComposer";
import type { TaskItem, TaskPatch } from "@/features/tasks/hooks/useTasks";
import { dueDateInputValue, dueDateStatus } from "@/features/tasks/lib/due-date";
import { subtaskProgress } from "@/features/tasks/lib/subtasks";
import { TASK_PRIORITIES } from "@shared/validators/board";
import { PRIORITY_STYLES } from "@/features/tasks/components/TaskDrawer";
import type { Section } from "../lib/view";

type Member = { userId: string; name: string; email: string };

type Props = {
  sections: Array<Section<{ id: string; title: string; position: number }, TaskItem>>;
  allTasks: TaskItem[];
  labels: LabelItem[];
  members: Member[];
  filtered: boolean;
  /** Section ids collapsed on first render (also used by tests). */
  initialCollapsed?: string[];
  /** localStorage key to persist collapsed sections per board. */
  storageKey?: string;
  onOpenTask: (task: TaskItem) => void;
  onUpdateTask: (taskId: string, patch: TaskPatch) => void;
  onSetLabels: (taskId: string, labelIds: string[]) => void;
  onAddTask: (listId: string, title: string) => void;
};

const COLS = ["w-[38%]", "w-[16%]", "w-[14%]", "w-[12%]", "w-[20%]"];
const HEADERS = ["Title", "Assignee", "Due date", "Priority", "Labels"];

function loadCollapsed(key: string | undefined, fallback: string[]): Set<string> {
  if (key && typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch {
      /* ignore corrupt storage */
    }
  }
  return new Set(fallback);
}

export function ListView({
  sections,
  allTasks,
  labels,
  members,
  filtered,
  initialCollapsed = [],
  storageKey,
  onOpenTask,
  onUpdateTask,
  onSetLabels,
  onAddTask,
}: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => loadCollapsed(storageKey, initialCollapsed));

  useEffect(() => {
    if (storageKey) {
      window.localStorage.setItem(storageKey, JSON.stringify([...collapsed]));
    }
  }, [collapsed, storageKey]);

  function toggleSection(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div data-testid="list-view" className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
      <div role="table" aria-label="Tasks grouped by section" className="min-w-[56rem]">
        <div role="rowgroup">
          <div
            role="row"
            className="flex border-b border-slate-800 px-3 py-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase"
          >
            {HEADERS.map((h, i) => (
              <div key={h} role="columnheader" className={`${COLS[i]} px-2`}>
                {h}
              </div>
            ))}
          </div>
        </div>

        {sections.map(({ list, tasks, doneCount }) => {
          const isCollapsed = collapsed.has(list.id);
          return (
            <div key={list.id} role="rowgroup" data-testid="list-section" aria-label={`Section ${list.title}`}>
              <div role="row">
                <div role="cell" aria-colspan={HEADERS.length}>
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleSection(list.id)}
                    className="flex w-full items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2 text-left text-sm font-semibold text-slate-200 hover:bg-slate-800/70"
                  >
                    {isCollapsed ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                    <span className="truncate">{list.title}</span>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-normal text-slate-400">
                      {doneCount}/{tasks.length}
                    </span>
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <>
                  {tasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      progress={subtaskProgress(allTasks, task.id)}
                      labels={labels}
                      members={members}
                      onOpenTask={onOpenTask}
                      onUpdateTask={onUpdateTask}
                      onSetLabels={onSetLabels}
                    />
                  ))}
                  {tasks.length === 0 && (
                    <div role="row">
                      <div role="cell" aria-colspan={HEADERS.length} className="px-5 py-2 text-xs text-slate-500">
                        {filtered ? "No matching cards" : "No tasks in this section"}
                      </div>
                    </div>
                  )}
                  <div role="row">
                    <div role="cell" aria-colspan={HEADERS.length} className="px-5 pb-2">
                      <TaskComposer onAdd={(title) => onAddTask(list.id, title)} />
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type RowProps = {
  task: TaskItem;
  progress: { done: number; total: number };
  labels: LabelItem[];
  members: Member[];
  onOpenTask: (task: TaskItem) => void;
  onUpdateTask: (taskId: string, patch: TaskPatch) => void;
  onSetLabels: (taskId: string, labelIds: string[]) => void;
};

const DUE_TEXT = { overdue: "text-rose-300", today: "text-amber-300", upcoming: "text-slate-200" } as const;

function TaskRow({ task, progress, labels, members, onOpenTask, onUpdateTask, onSetLabels }: RowProps) {
  const due = dueDateStatus(task.dueDate, task.isCompleted);
  const taskLabels = labels.filter((l) => task.labelIds.includes(l.id));
  const assignee = members.find((m) => m.userId === task.assigneeId);

  return (
    <div
      role="row"
      data-testid="list-row"
      className="flex items-center border-b border-slate-800/70 px-3 py-1.5 text-sm hover:bg-slate-800/30"
    >
      <div role="cell" className={`${COLS[0]} flex items-center gap-2 px-2`}>
        <input
          type="checkbox"
          checked={task.isCompleted}
          onChange={() => onUpdateTask(task.id, { isCompleted: !task.isCompleted })}
          aria-label={`Mark "${task.title}" ${task.isCompleted ? "incomplete" : "complete"}`}
          className="h-4 w-4 shrink-0 accent-sky-500"
        />
        <button
          type="button"
          onClick={() => onOpenTask(task)}
          className={`truncate text-left hover:underline ${
            task.isCompleted ? "text-slate-500 line-through" : "text-slate-100"
          }`}
        >
          {task.title}
        </button>
        {progress.total > 0 && (
          <span className="shrink-0 rounded bg-slate-800 px-1.5 text-[10px] text-slate-300">
            ☑ {progress.done}/{progress.total}
          </span>
        )}
      </div>

      <div role="cell" className={`${COLS[1]} flex items-center gap-1.5 px-2`}>
        {assignee && <Avatar userId={assignee.userId} name={assignee.name} />}
        <select
          value={task.assigneeId ?? ""}
          onChange={(e) => onUpdateTask(task.id, { assigneeId: e.target.value || null })}
          aria-label={`Assignee for ${task.title}`}
          className="w-full min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-slate-200 outline-none hover:border-slate-700 focus:border-sky-500"
        >
          <option value="">Unassigned</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId} className="bg-slate-900">
              {m.name}
            </option>
          ))}
        </select>
      </div>

      <div role="cell" className={`${COLS[2]} px-2`}>
        <input
          type="date"
          value={dueDateInputValue(task.dueDate)}
          onChange={(e) => onUpdateTask(task.id, { dueDate: e.target.value || null })}
          aria-label={`Due date for ${task.title}`}
          className={`w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-xs outline-none hover:border-slate-700 focus:border-sky-500 ${
            DUE_TEXT[due ?? "upcoming"]
          }`}
        />
      </div>

      <div role="cell" className={`${COLS[3]} px-2`}>
        <select
          value={task.priority}
          onChange={(e) => onUpdateTask(task.id, { priority: e.target.value as TaskItem["priority"] })}
          aria-label={`Priority for ${task.title}`}
          className={`rounded px-1.5 py-0.5 text-xs font-medium capitalize outline-none ${PRIORITY_STYLES[task.priority]}`}
        >
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p} className="bg-slate-900 text-slate-100">
              {p}
            </option>
          ))}
        </select>
      </div>

      <div role="cell" className={`${COLS[4]} px-2`}>
        <details className="relative">
          <summary
            aria-label={`Edit labels for ${task.title}`}
            className="flex cursor-pointer list-none flex-wrap gap-1"
          >
            {taskLabels.length > 0 ? (
              taskLabels.map((l) => <LabelPill key={l.id} label={l} compact />)
            ) : (
              <span className="text-xs text-slate-600">—</span>
            )}
          </summary>
          <div className="absolute top-full left-0 z-20 mt-1 w-48 space-y-1 rounded-lg border border-slate-700 bg-slate-900 p-2 shadow-xl">
            {labels.length === 0 && <p className="text-xs text-slate-500">No labels on this board</p>}
            {labels.map((l) => {
              const on = task.labelIds.includes(l.id);
              return (
                <label key={l.id} className="flex items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      onSetLabels(task.id, on ? task.labelIds.filter((id) => id !== l.id) : [...task.labelIds, l.id])
                    }
                    className="accent-sky-500"
                  />
                  <LabelPill label={l} compact />
                </label>
              );
            })}
          </div>
        </details>
      </div>
    </div>
  );
}
