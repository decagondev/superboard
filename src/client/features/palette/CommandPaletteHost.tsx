import { useCallback, useEffect, useMemo, useState } from "react";
import { useLists } from "@/features/lists/hooks/useLists";
import { parseView } from "@/features/lists/lib/view";
import { buildNewTask, useCreateTask, useTasks } from "@/features/tasks/hooks/useTasks";
import { showToast } from "@/lib/toast";
import { useSearchParam } from "@/lib/url-state";
import { CommandPalette } from "./CommandPalette";
import type { BoardView, PaletteContext } from "./commands";
import { shortcutFor } from "./shortcuts";

type Props = {
  boards: Array<{ id: string; name: string }>;
  openBoard: { id: string; name: string } | null;
  onGoToBoard: (boardId: string) => void;
  onGoToBoards: () => void;
  onGoToMyTasks: () => void;
  onClearFilters: () => void;
};

/** Dispatched by the header button so mouse users can open the palette too. */
export const OPEN_PALETTE_EVENT = "superboard:open-palette";

const COMPOSER_SELECTOR = 'input[aria-label="New card title"]';
const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"]';

/**
 * Owns the global keyboard shortcuts and the command palette:
 *   Ctrl/Cmd+K  toggle the palette (works inside inputs too)
 *   N           focus the first "Add a card…" composer; if none is on screen (e.g. calendar view),
 *               open the palette so a title can be typed and a list chosen
 */
export function CommandPaletteHost({ boards, openBoard, onGoToBoard, onGoToBoards, onGoToMyTasks, onClearFilters }: Props) {
  const [open, setOpen] = useState(false);
  const boardId = openBoard?.id ?? null;
  const { data: listsData } = useLists(boardId);
  const { data: tasksData } = useTasks(boardId);
  const createTask = useCreateTask(boardId);
  const [viewParam, setViewParam] = useSearchParam("view");

  const lists = listsData?.lists ?? [];
  const allTasks = tasksData?.tasks ?? [];

  const createCard = useCallback(
    (listId: string, title: string) => {
      if (!boardId) return;
      createTask.mutate(buildNewTask(boardId, listId, title, allTasks));
      const listTitle = lists.find((l) => l.id === listId)?.title ?? "the list";
      showToast(`Added "${title}" to ${listTitle}`, { kind: "success" });
    },
    [boardId, createTask, allTasks, lists]
  );

  const context: PaletteContext = useMemo(
    () => ({
      boards,
      openBoard,
      lists: [...lists].sort((a, b) => a.position - b.position),
      view: parseView(viewParam) as BoardView,
      actions: {
        goToBoard: onGoToBoard,
        goToBoards: onGoToBoards,
        goToMyTasks: onGoToMyTasks,
        setView: (v) => setViewParam(v === "board" ? null : v, { replace: true }),
        clearFilters: onClearFilters,
        createTask: createCard,
      },
    }),
    [boards, openBoard, lists, viewParam, onGoToBoard, onGoToBoards, onGoToMyTasks, onClearFilters, setViewParam, createCard]
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const action = shortcutFor(e, { dialogOpen: Boolean(document.querySelector(MODAL_SELECTOR)) });
      if (action === "palette") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (action === "new-task" && boardId) {
        e.preventDefault();
        const composer = document.querySelector<HTMLInputElement>(COMPOSER_SELECTOR);
        if (composer) {
          composer.scrollIntoView?.({ block: "nearest" });
          composer.focus();
        } else {
          setOpen(true);
        }
      }
    }
    const onOpenRequest = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpenRequest);
    };
  }, [boardId]);

  return <CommandPalette open={open} onClose={() => setOpen(false)} context={context} />;
}
