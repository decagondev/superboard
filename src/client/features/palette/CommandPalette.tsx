import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { buildCommands, rankCommands, type Command, type PaletteContext } from "./commands";

type Props = {
  open: boolean;
  onClose: () => void;
  context: PaletteContext;
};

/**
 * Cmd/Ctrl+K palette using the ARIA combobox + listbox pattern: focus stays in the input while
 * arrow keys move `aria-activedescendant`, so screen readers announce each option as it is reached.
 */
export function CommandPalette({ open, onClose, context }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-opt-${i}`;

  const results: Command[] = useMemo(
    () => (open ? rankCommands(buildCommands(context, query), query) : []),
    [open, context, query]
  );

  // Remember where focus was, focus the input, and put focus back on close.
  useEffect(() => {
    if (!open) return;
    returnFocusTo.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
    return () => {
      returnFocusTo.current?.focus?.();
    };
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    document.getElementById(optionId(active))?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, results.length]);

  if (!open) return null;

  function run(cmd: Command | undefined) {
    if (!cmd) return;
    onClose();
    cmd.run();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const n = results.length;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (n) setActive((i) => (i + 1) % n);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (n) setActive((i) => (i - 1 + n) % n);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        if (n) setActive(n - 1);
        break;
      case "Enter":
        e.preventDefault();
        run(results[active]);
        break;
      case "Escape":
        e.preventDefault();
        onClose();
        break;
      case "Tab":
        e.preventDefault(); // focus is deliberately trapped in the input
        break;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[15vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-800 px-3">
          <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results.length ? optionId(active) : undefined}
            aria-label="Search commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={context.openBoard ? "Type a command, or a card title to add it…" : "Type a command or board name…"}
            className="w-full bg-transparent py-3 text-sm text-slate-100 outline-none placeholder:text-slate-500"
          />
        </div>

        <ul id={listId} role="listbox" aria-label="Commands" className="max-h-72 overflow-y-auto p-1">
          {results.map((cmd, i) => (
            <li
              key={cmd.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={() => run(cmd)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                i === active ? "bg-sky-600/30 text-white" : "text-slate-200"
              }`}
            >
              <span className="truncate">{cmd.label}</span>
              <span className="shrink-0 text-[10px] tracking-wider text-slate-500 uppercase">{cmd.section}</span>
            </li>
          ))}
        </ul>

        {results.length === 0 && (
          <p className="px-4 py-6 text-center text-sm text-slate-500">No matching commands.</p>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {results.length === 0 ? "No results" : `${results.length} result${results.length === 1 ? "" : "s"}`}
        </p>

        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-800 px-3 py-2 text-[11px] text-slate-500">
          <span>↑↓ navigate</span>
          <span>Enter select</span>
          <span>Esc close</span>
          {!context.openBoard && <span>Open a board to add cards by typing a title</span>}
        </div>
      </div>
    </div>
  );
}
