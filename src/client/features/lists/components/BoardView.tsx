import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, KanbanSquare, List as ListIcon, Plus } from "lucide-react";
import {
  useCreateList,
  useDeleteList,
  useLists,
  useMoveList,
  useRenameList,
} from "../hooks/useLists";
import {
  closestCenter,
  closestCorners,
  type CollisionDetection,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { sortByPosition } from "@shared/utils/fractional-index";
import { computeReorder } from "@shared/utils/reorder";
import { COLUMN_PREFIX, ListColumn, LIST_DROP_PREFIX } from "./ListColumn";
import { CalendarView } from "@/features/calendar/components/CalendarView";
import { formatMonthParam, parseMonth } from "@/features/calendar/lib/calendar";
import { ListView } from "./ListView";
import { groupIntoSections, parseView } from "../lib/view";
import { TaskCardOverlay } from "@/features/tasks/components/TaskCard";
import { TaskDrawer } from "@/features/tasks/components/TaskDrawer";
import { useSearchParam } from "@/lib/url-state";
import { computeMove } from "@/features/tasks/lib/move";
import {
  useCreateLabel,
  useDeleteLabel,
  useLabels,
  useUpdateLabel,
} from "@/features/labels/hooks/useLabels";
import { authClient } from "@/lib/auth";
import { useWorkspaceMembers } from "@/features/workspaces/hooks/useWorkspaces";
import { FilterBar } from "@/features/tasks/components/FilterBar";
import { useTaskFilters } from "@/features/tasks/hooks/useTaskFilters";
import { filterTasks, hasActiveFilters } from "@/features/tasks/lib/filter";
import { subtaskProgress, subtasksOf, topLevelTasks } from "@/features/tasks/lib/subtasks";
import {
  buildNewTask,
  useCreateTask,
  useDeleteTask,
  useMoveTask,
  useTasks,
  useToggleTask,
  useSetTaskLabels,
  useUpdateTask,
} from "@/features/tasks/hooks/useTasks";

type Props = {
  workspaceId: string;
  boardId: string;
  boardName: string;
  boardColor: string;
  onBack: () => void;
};

export function BoardView({ workspaceId, boardId, boardName, boardColor, onBack }: Props) {
  const { data, isLoading } = useLists(boardId);
  const createList = useCreateList(boardId);
  const renameList = useRenameList(boardId);
  const deleteList = useDeleteList(boardId);
  const { data: tasksData } = useTasks(boardId);
  const createTask = useCreateTask(boardId);
  const toggleTask = useToggleTask(boardId);
  const deleteTask = useDeleteTask(boardId);
  const moveTask = useMoveTask(boardId);
  const updateTask = useUpdateTask(boardId);
  const setTaskLabels = useSetTaskLabels(boardId);
  const { data: labelsData } = useLabels(boardId);
  const createLabel = useCreateLabel(boardId);
  const updateLabel = useUpdateLabel(boardId);
  const deleteLabel = useDeleteLabel(boardId);
  const boardLabels = labelsData?.labels ?? [];
  const { data: membersData } = useWorkspaceMembers(workspaceId);
  const members = membersData?.members ?? [];
  const { data: session } = authClient.useSession();
  const [openTaskId, setOpenTaskId] = useSearchParam("task");
  const [viewParam, setViewParam] = useSearchParam("view");
  const view = parseView(viewParam);
  const [monthParam, setMonthParam] = useSearchParam("month");
  const calendarMonth = parseMonth(monthParam);
  const moveList = useMoveList(boardId);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const [title, setTitle] = useState("");

  const lists = sortByPosition(data?.lists ?? []);
  const allTasks = tasksData?.tasks ?? [];
  const topTasks = topLevelTasks(allTasks);
  const { filters, update: updateFilters, clear: clearFilters } = useTaskFilters();
  const filtersActive = hasActiveFilters(filters);
  const visibleTasks = filterTasks(allTasks, filters, {
    currentUserId: session?.user.id ?? null,
    knownLabelIds: labelsData ? new Set(boardLabels.map((l) => l.id)) : undefined,
  });
  const openTask = openTaskId ? topTasks.find((t) => t.id === openTaskId) ?? null : null;

  // A stale or foreign ?task= id (deleted card, shared link) is dropped once tasks have loaded.
  useEffect(() => {
    if (openTaskId && tasksData && !openTask) setOpenTaskId(null, { replace: true });
  }, [openTaskId, tasksData, openTask, setOpenTaskId]);

  // Lists only collide with other columns; cards only with cards and list drop zones.
  const collisionDetection: CollisionDetection = (args) => {
    const isListDrag = args.active.data.current?.type === "list";
    const droppableContainers = args.droppableContainers.filter((c) =>
      isListDrag
        ? String(c.id).startsWith(COLUMN_PREFIX)
        : !String(c.id).startsWith(COLUMN_PREFIX)
    );
    return (isListDrag ? closestCenter : closestCorners)({ ...args, droppableContainers });
  };

  function handleDragStart(event: DragStartEvent) {
    if (event.active.data.current?.type === "list") {
      setActiveListId(String(event.active.id).slice(COLUMN_PREFIX.length));
    } else {
      setActiveTaskId(String(event.active.id));
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveTaskId(null);
    setActiveListId(null);
    const { active, over } = event;
    if (!over) return;

    if (active.data.current?.type === "list") {
      const overId = String(over.id);
      if (!overId.startsWith(COLUMN_PREFIX)) return;
      const activeRect = active.rect.current.translated;
      const placeAfter = Boolean(
        activeRect && activeRect.left > over.rect.left + over.rect.width / 2
      );
      const move = computeReorder(
        lists,
        String(active.id).slice(COLUMN_PREFIX.length),
        overId.slice(COLUMN_PREFIX.length),
        placeAfter
      );
      if (move) moveList.mutate(move);
      return;
    }

    const overId = String(over.id);
    let targetListId: string;
    let overTaskId: string | null = null;
    if (overId.startsWith(LIST_DROP_PREFIX)) {
      targetListId = overId.slice(LIST_DROP_PREFIX.length);
    } else {
      const overTask = topTasks.find((t) => t.id === overId);
      if (!overTask) return;
      targetListId = overTask.listId;
      overTaskId = overTask.id;
    }

    const activeRect = active.rect.current.translated;
    const placeAfter = Boolean(
      overTaskId && activeRect && activeRect.top > over.rect.top + over.rect.height / 2
    );

    const move = computeMove(topTasks, String(active.id), targetListId, overTaskId, placeAfter);
    if (move) moveTask.mutate(move);
  }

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
        <div
          role="group"
          aria-label="Board view"
          data-testid="view-switcher"
          className="ml-auto flex overflow-hidden rounded-lg border border-slate-700 text-xs"
        >
          {(
            [
              ["board", "Board", KanbanSquare],
              ["list", "List", ListIcon],
              ["calendar", "Calendar", CalendarDays],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setViewParam(value === "board" ? null : value, { replace: true })}
              className={`inline-flex items-center gap-1 px-3 py-1.5 ${
                view === value ? "bg-sky-600 text-white" : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <FilterBar
        filters={filters}
        onChange={updateFilters}
        onClear={clearFilters}
        members={members}
        labels={boardLabels}
        visibleCount={visibleTasks.length}
        totalCount={topTasks.length}
      />

      {isLoading ? (
        <p className="text-sm text-slate-400">Loading lists...</p>
      ) : view === "calendar" ? (
        <CalendarView
          tasks={visibleTasks}
          month={calendarMonth}
          onMonthChange={(m) =>
            setMonthParam(m === "today" ? null : formatMonthParam(m), { replace: true })
          }
          onOpenTask={(t) => setOpenTaskId(t.id)}
          onSetDueDate={(taskId, dueDate) => updateTask.mutate({ taskId, dueDate })}
        />
      ) : view === "list" ? (
        <>
          <ListView
            sections={groupIntoSections(lists, visibleTasks)}
            allTasks={allTasks}
            labels={boardLabels}
            members={members}
            filtered={filtersActive}
            storageKey={`taskflow_list_collapsed_${boardId}`}
            onOpenTask={(t) => setOpenTaskId(t.id)}
            onUpdateTask={(taskId, patch) => updateTask.mutate({ taskId, ...patch })}
            onSetLabels={(taskId, labelIds) => setTaskLabels.mutate({ taskId, labelIds })}
            onAddTask={(listId, cardTitle) =>
              createTask.mutate(buildNewTask(boardId, listId, cardTitle, allTasks))
            }
          />
          <form onSubmit={handleAdd} className="mt-3 flex max-w-sm items-center gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lists.length === 0 ? "Add your first section…" : "Add a section…"}
              maxLength={100}
              aria-label="New list title"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={createList.isPending}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>
        </>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setActiveTaskId(null);
            setActiveListId(null);
          }}
        >
        <div className="flex items-start gap-4 overflow-x-auto pb-4">
          <SortableContext
            items={lists.map((l) => `${COLUMN_PREFIX}${l.id}`)}
            strategy={horizontalListSortingStrategy}
          >
          {lists.map((list) => (
            <ListColumn
              key={list.id}
              list={list}
              tasks={sortByPosition(visibleTasks.filter((t) => t.listId === list.id))}
              filtered={filtersActive}
              getProgress={(id) => subtaskProgress(allTasks, id)}
              getLabels={(t) => boardLabels.filter((l) => t.labelIds.includes(l.id))}
              getAssignee={(t) => {
                const m = members.find((x) => x.userId === t.assigneeId);
                return m ? { userId: m.userId, name: m.name } : null;
              }}
              onRename={(next) => renameList.mutate({ listId: list.id, title: next })}
              onDelete={() => deleteList.mutate(list.id)}
              onAddTask={(cardTitle) =>
                createTask.mutate(buildNewTask(boardId, list.id, cardTitle, allTasks))
              }
              onToggleTask={(t) =>
                toggleTask.mutate({ taskId: t.id, isCompleted: !t.isCompleted })
              }
              onDeleteTask={(t) => deleteTask.mutate(t.id)}
              onOpenTask={(t) => setOpenTaskId(t.id)}
            />
          ))}
          </SortableContext>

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
        <DragOverlay>
          {activeListId ? (
            <div className="w-72 rounded-xl border border-sky-500/60 bg-slate-900 p-3 text-sm font-semibold text-slate-100 shadow-xl">
              {lists.find((l) => l.id === activeListId)?.title}
            </div>
          ) : activeTaskId ? (
            (() => {
              const t = allTasks.find((x) => x.id === activeTaskId);
              return t ? <TaskCardOverlay task={t} /> : null;
            })()
          ) : null}
        </DragOverlay>
        </DndContext>
      )}
      {openTask && (
        <TaskDrawer
          key={openTask.id}
          task={openTask}
          listTitle={lists.find((l) => l.id === openTask.listId)?.title}
          onClose={() => setOpenTaskId(null)}
          onUpdate={(patch) => updateTask.mutate({ taskId: openTask.id, ...patch })}
          subtasks={subtasksOf(allTasks, openTask.id)}
          onAddSubtask={(subTitle) =>
            createTask.mutate(
              buildNewTask(boardId, openTask.listId, subTitle, allTasks, openTask.id)
            )
          }
          onToggleSubtask={(t) =>
            toggleTask.mutate({ taskId: t.id, isCompleted: !t.isCompleted })
          }
          onDeleteSubtask={(t) => deleteTask.mutate(t.id)}
          labels={boardLabels}
          members={members}
          currentUserId={session?.user.id ?? null}
          onToggleLabel={(labelId) =>
            setTaskLabels.mutate({
              taskId: openTask.id,
              labelIds: openTask.labelIds.includes(labelId)
                ? openTask.labelIds.filter((id) => id !== labelId)
                : [...openTask.labelIds, labelId],
            })
          }
          onCreateLabel={(input) => createLabel.mutateAsync(input)}
          onUpdateLabel={(input) => updateLabel.mutate(input)}
          onDeleteLabel={(id) => deleteLabel.mutate(id)}
        />
      )}
    </section>
  );
}
