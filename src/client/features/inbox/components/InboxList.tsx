import { PRIORITY_STYLES } from "@/features/tasks/components/TaskDrawer";
import { formatDueDate } from "@/features/tasks/lib/due-date";
import { INBOX_BUCKETS, type InboxBucket } from "@shared/utils/inbox";
import type { InboxData, InboxItem } from "../hooks/useMyTasks";

const BUCKET_META: Record<InboxBucket, { title: string; tone: string }> = {
  overdue: { title: "Overdue", tone: "text-rose-300" },
  today: { title: "Today", tone: "text-amber-300" },
  upcoming: { title: "Upcoming", tone: "text-sky-300" },
  noDate: { title: "No date", tone: "text-slate-300" },
};

type Props = {
  data: InboxData;
  onOpen: (item: InboxItem) => void;
  /** Id of the task whose drawer is open, highlighted so the user keeps their place. */
  selectedId?: string | null;
};

export function InboxList({ data, onOpen, selectedId = null }: Props) {
  if (data.total === 0) {
    return (
      <p data-testid="inbox-empty" className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
        You&apos;re all caught up. Nothing is assigned to you.
      </p>
    );
  }

  return (
    <div className="space-y-5" data-testid="inbox">
      {INBOX_BUCKETS.map((bucket) => {
        const items = data.groups[bucket];
        if (items.length === 0) return null;
        const meta = BUCKET_META[bucket];
        return (
          <section key={bucket} aria-label={meta.title} data-testid={`inbox-${bucket}`}>
            <h4 className={`mb-2 flex items-center gap-2 text-sm font-semibold ${meta.tone}`}>
              {meta.title}
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-normal text-slate-400">
                {items.length}
              </span>
            </h4>
            <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
              {items.map((item) => (
                <li
                  key={item.id}
                  data-testid="inbox-item"
                  className={`flex items-center gap-3 px-3 py-2 ${selectedId === item.id ? "bg-sky-500/10" : "hover:bg-slate-800/40"}`}
                >
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="min-w-0 flex-1 truncate text-left text-sm text-slate-100 hover:underline"
                  >
                    {item.title}
                  </button>
                  <span className="hidden min-w-0 items-center gap-1.5 text-xs text-slate-400 sm:flex">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: item.boardColor }} />
                    <span className="truncate">
                      {item.boardName} · {item.listTitle}
                    </span>
                  </span>
                  {item.dueDate && (
                    <span className={`shrink-0 text-xs ${meta.tone}`}>{formatDueDate(item.dueDate)}</span>
                  )}
                  {item.priority !== "medium" && (
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${PRIORITY_STYLES[item.priority]}`}>
                      {item.priority}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
