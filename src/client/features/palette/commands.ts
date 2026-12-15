export type CommandSection = "Navigate" | "View" | "Actions" | "Create";

export type Command = {
  id: string;
  label: string;
  section: CommandSection;
  /** Extra words that should match, e.g. a board's name. */
  keywords?: string[];
  run: () => void;
};

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").trim();

/** Subsequence match ("gtb" ~ "go to board"); tighter matches score higher. */
function subsequenceScore(q: string, t: string): number {
  let ti = 0;
  let gaps = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return 0;
    gaps += found - ti;
    ti = found + 1;
  }
  return Math.max(1, 100 - gaps);
}

/** 0 = no match. Exact > prefix > word-prefix > substring > fuzzy subsequence. */
export function scoreText(query: string, text: string): number {
  const q = norm(query);
  const t = norm(text);
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800;
  if (t.split(/[\s\-_:/]+/).some((w) => w.startsWith(q))) return 600;
  if (t.includes(q)) return 400;
  return subsequenceScore(q, t);
}

/** Every whitespace-separated term must match; the score is the sum, so "go prod" finds "Go to board: Production". */
function scoreCommand(query: string, cmd: Command): number {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return 1;
  let total = 0;
  for (const term of terms) {
    const best = Math.max(
      scoreText(term, cmd.label),
      ...(cmd.keywords ?? []).map((k) => scoreText(term, k) * 0.8)
    );
    if (best <= 0) return 0;
    total += best;
  }
  return total;
}

/**
 * Filters and orders commands for a query. With no query, "Create" commands are hidden (they only
 * make sense once the user has typed a title). With a query they always appear, after real matches.
 */
export function rankCommands(commands: readonly Command[], query: string): Command[] {
  const hasQuery = norm(query).length > 0;
  const scored = commands
    .map((cmd, index) => {
      if (cmd.section === "Create") return { cmd, index, score: hasQuery ? 0.5 : 0 };
      return { cmd, index, score: hasQuery ? scoreCommand(query, cmd) : 1 };
    })
    .filter((s) => s.score > 0);
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((s) => s.cmd);
}

export type BoardView = "board" | "list" | "calendar";

export type PaletteContext = {
  boards: Array<{ id: string; name: string }>;
  openBoard: { id: string; name: string } | null;
  lists: Array<{ id: string; title: string }>;
  view: BoardView;
  actions: {
    goToBoard: (boardId: string) => void;
    goToBoards: () => void;
    goToMyTasks: () => void;
    setView: (view: BoardView) => void;
    clearFilters: () => void;
    createTask: (listId: string, title: string) => void;
  };
};

const MAX_TITLE = 200;
const VIEW_LABEL: Record<BoardView, string> = { board: "Board", list: "List", calendar: "Calendar" };

/** All commands available in the current context. `query` is used to offer "add this as a card". */
export function buildCommands(ctx: PaletteContext, query: string): Command[] {
  const { actions } = ctx;
  const commands: Command[] = [
    { id: "nav:my-tasks", label: "Go to My Tasks", section: "Navigate", keywords: ["inbox", "assigned"], run: actions.goToMyTasks },
    { id: "nav:boards", label: "Go to all boards", section: "Navigate", keywords: ["dashboard", "home"], run: actions.goToBoards },
    ...ctx.boards.map<Command>((b) => ({
      id: `board:${b.id}`,
      label: `Go to board: ${b.name}`,
      section: "Navigate",
      keywords: [b.name],
      run: () => actions.goToBoard(b.id),
    })),
  ];

  if (ctx.openBoard) {
    for (const view of Object.keys(VIEW_LABEL) as BoardView[]) {
      if (view === ctx.view) continue;
      commands.push({ id: `view:${view}`, label: `Switch to ${VIEW_LABEL[view]} view`, section: "View", run: () => actions.setView(view) });
    }
    commands.push({ id: "action:clear-filters", label: "Clear all filters", section: "Actions", keywords: ["reset", "search"], run: actions.clearFilters });

    const title = query.trim();
    if (title && title.length <= MAX_TITLE) {
      ctx.lists.forEach((list, i) => {
        commands.push({
          id: `create:${list.id}`,
          label: `Add card "${title}" to ${list.title}${i === 0 ? " (first list)" : ""}`,
          section: "Create",
          run: () => actions.createTask(list.id, title),
        });
      });
    }
  }
  return commands;
}
