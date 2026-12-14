const SAMPLE_COLUMNS = [
  {
    title: "Wave 0 — Foundation",
    cards: [
      { id: "S01", title: "Walking Skeleton & D1 Health Check", tag: "E1" },
      { id: "S04", title: "Better Auth + D1 Session Middleware", tag: "E2" },
    ],
  },
  {
    title: "Wave 1 — Core Kanban MVP",
    cards: [
      { id: "S07", title: "Board CRUD, Color Themes & Favorites", tag: "E3" },
      { id: "S10", title: "Task Drag-and-Drop + Optimistic UI", tag: "E4" },
    ],
  },
  {
    title: "Wave 2 — Task Depth",
    cards: [
      { id: "S13", title: "Task Detail Slide-Over Drawer", tag: "E5" },
      { id: "S18", title: "Board Filter Bar & Instant Search", tag: "E6" },
    ],
  },
];

export function KanbanBoardSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {SAMPLE_COLUMNS.map((col) => (
        <div
          key={col.title}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
        >
          <h2 className="mb-3 text-sm font-semibold text-slate-200">
            {col.title}
          </h2>
          <div className="space-y-2.5">
            {col.cards.map((card) => (
              <div
                key={card.id}
                className="rounded-lg border border-slate-800 bg-slate-950 p-3 shadow-sm"
              >
                <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono text-sky-400">{card.id}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px]">
                    {card.tag}
                  </span>
                </div>
                <p className="text-sm text-slate-100">{card.title}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
