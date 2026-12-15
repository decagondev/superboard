import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DragHandle } from "@/components/DragHandle";
import { SCREEN_READER_INSTRUCTIONS, buildAnnouncements, calendarLookup } from "@/features/lists/lib/announcements";
import type { TaskItem } from "@/features/tasks/hooks/useTasks";
import { PRIORITY_STYLES } from "@/features/tasks/components/TaskDrawer";
import {
  DAY_PREFIX,
  UNSCHEDULED_ID,
  groupByDueDate,
  localTodayKey,
  monthGrid,
  monthLabel,
  resolveDrop,
  shiftMonth,
  type YearMonth,
} from "../lib/calendar";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_CHIPS = 3;

type Props = {
  /** Visible (already filtered) top-level tasks. */
  tasks: TaskItem[];
  month: YearMonth;
  onMonthChange: (month: YearMonth | "today") => void;
  onOpenTask: (task: TaskItem) => void;
  onSetDueDate: (taskId: string, dueDate: string | null) => void;
  /** Overridable for tests. */
  todayKey?: string;
  /** Day keys whose "+N more" is expanded on first render (tests). */
  initiallyExpanded?: string[];
};

function Chip({ task, onOpen }: { task: TaskItem; onOpen: (t: TaskItem) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: task.id,
    data: { type: "calendar-task" },
  });
  const { onPointerDown, ...handleListeners } = (listeners ?? {}) as Record<string, unknown> & {
    onPointerDown?: React.PointerEventHandler;
  };
  return (
    <div
      ref={setNodeRef}
      data-testid="calendar-chip"
      onPointerDown={onPointerDown}
      className={`flex touch-none items-center gap-0.5 rounded px-1 py-0.5 text-[11px] ${
        PRIORITY_STYLES[task.priority]
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <DragHandle
        ref={setActivatorNodeRef}
        size="sm"
        label={`Move task ${task.title} to another day`}
        {...attributes}
        {...(handleListeners as Record<string, never>)}
      />
      <button
        type="button"
        onClick={() => onOpen(task)}
        aria-label={`Open task ${task.title}`}
        className={`min-w-0 flex-1 truncate text-left ${task.isCompleted ? "line-through opacity-60" : ""}`}
      >
        {task.title}
      </button>
    </div>
  );
}

function DayCell({
  dayKey,
  day,
  inMonth,
  isToday,
  tasks,
  expanded,
  onToggleExpanded,
  onOpen,
}: {
  dayKey: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  tasks: TaskItem[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onOpen: (t: TaskItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${DAY_PREFIX}${dayKey}` });
  const shown = expanded ? tasks : tasks.slice(0, MAX_CHIPS);
  const hidden = tasks.length - shown.length;

  return (
    <div
      ref={setNodeRef}
      data-testid="calendar-day"
      data-date={dayKey}
      className={`min-h-24 space-y-1 border-r border-b border-slate-800 p-1.5 ${
        inMonth ? "bg-slate-900/60" : "bg-slate-950/70 text-slate-600"
      } ${isOver ? "bg-sky-500/10 ring-1 ring-sky-500/60 ring-inset" : ""}`}
    >
      <div
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
          isToday ? "bg-sky-600 font-semibold text-white" : inMonth ? "text-slate-300" : "text-slate-600"
        }`}
        aria-label={isToday ? `Today, day ${day}` : undefined}
      >
        {day}
      </div>
      {shown.map((t) => (
        <Chip key={t.id} task={t} onOpen={onOpen} />
      ))}
      {(hidden > 0 || (expanded && tasks.length > MAX_CHIPS)) && (
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="text-[10px] text-slate-400 hover:text-white"
        >
          {expanded ? "Show less" : `+${hidden} more`}
        </button>
      )}
    </div>
  );
}

/** Must render inside <DndContext> so its droppable registers (dropping here clears the due date). */
function UnscheduledPanel({ tasks, onOpen }: { tasks: TaskItem[]; onOpen: (t: TaskItem) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: UNSCHEDULED_ID });
  return (
    <aside
      ref={setNodeRef}
      data-testid="calendar-unscheduled"
      aria-label="Unscheduled tasks"
      className={`w-full shrink-0 rounded-xl border p-3 lg:w-56 ${
        isOver ? "border-sky-500/60 bg-sky-500/10" : "border-slate-800 bg-slate-900/60"
      }`}
    >
      <h4 className="mb-2 text-xs font-semibold text-slate-300">
        No due date <span className="font-normal text-slate-500">({tasks.length})</span>
      </h4>
      <p className="mb-2 text-[11px] text-slate-500">
        Drag a card onto a day to schedule it, or back here to clear its date.
      </p>
      <div className="space-y-1">
        {tasks.map((t) => (
          <Chip key={t.id} task={t} onOpen={onOpen} />
        ))}
        {tasks.length === 0 && <p className="text-xs text-slate-600">Everything is scheduled</p>}
      </div>
    </aside>
  );
}

export function CalendarView({
  tasks,
  month,
  onMonthChange,
  onOpenTask,
  onSetDueDate,
  todayKey = localTodayKey(),
  initiallyExpanded = [],
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(initiallyExpanded));
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const byDate = groupByDueDate(tasks);
  const unscheduled = tasks.filter((t) => !t.dueDate);
  const weeks = monthGrid(month);
  const active = activeId ? tasks.find((t) => t.id === activeId) ?? null : null;

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const task = tasks.find((t) => t.id === String(event.active.id));
    if (!task) return;
    const result = resolveDrop(task, event.over ? String(event.over.id) : null);
    if (result.changed) onSetDueDate(task.id, result.dueDate);
  }

  function toggleExpanded(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements: buildAnnouncements(calendarLookup(tasks, DAY_PREFIX)),
        screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
      }}
      onDragStart={(e) => setActiveId(String(e.active.id))}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div data-testid="calendar-view" className="flex flex-col gap-4 lg:flex-row">
        <div className="min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-800">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2">
            <h4 className="text-sm font-semibold text-slate-100" aria-live="polite">
              {monthLabel(month)}
            </h4>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => onMonthChange(shiftMonth(month, -1))}
                className="rounded p-1 text-slate-300 hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onMonthChange("today")}
                className="rounded border border-slate-700 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => onMonthChange(shiftMonth(month, 1))}
                className="rounded p-1 text-slate-300 hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-900/80 text-center text-[11px] text-slate-500">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {weeks.flat().map((d) => (
              <DayCell
                key={d.key}
                dayKey={d.key}
                day={d.day}
                inMonth={d.inMonth}
                isToday={d.key === todayKey}
                tasks={byDate.get(d.key) ?? []}
                expanded={expanded.has(d.key)}
                onToggleExpanded={() => toggleExpanded(d.key)}
                onOpen={onOpenTask}
              />
            ))}
          </div>
        </div>

        <UnscheduledPanel tasks={unscheduled} onOpen={onOpenTask} />
      </div>

      <DragOverlay>
        {active ? (
          <div className={`rounded px-1.5 py-0.5 text-[11px] shadow-xl ${PRIORITY_STYLES[active.priority]}`}>
            {active.title}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
