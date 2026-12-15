import { useState, type FormEvent } from "react";
import { LayoutGrid, Plus, Star, Trash2 } from "lucide-react";
import {
  useBoards,
  useCreateBoard,
  useDeleteBoard,
  useUpdateBoard,
} from "../hooks/useBoards";

export const BOARD_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
] as const;

type Props = {
  workspaceId: string;
  currentUserRole: "admin" | "member";
  onOpenBoard?: (board: { id: string; name: string; color: string }) => void;
};

export function BoardDashboard({ workspaceId, currentUserRole, onOpenBoard }: Props) {
  const { data, isLoading } = useBoards(workspaceId);
  const createBoard = useCreateBoard(workspaceId);
  const updateBoard = useUpdateBoard(workspaceId);
  const deleteBoard = useDeleteBoard(workspaceId);

  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(BOARD_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const boards = data?.boards ?? [];
  const isAdmin = currentUserRole === "admin";

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return;
    try {
      await createBoard.mutateAsync({ name: name.trim(), color });
      setName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create board");
    }
  }

  return (
    <section aria-label="Boards" className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-4 flex items-center gap-2">
        <LayoutGrid className="h-4 w-4 text-sky-400" />
        <h3 className="text-sm font-semibold text-slate-100">
          Boards ({boards.length})
        </h3>
      </div>

      <form onSubmit={handleCreate} className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New board name"
          maxLength={100}
          aria-label="New board name"
          className="min-w-48 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
        />
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Board color">
          {BOARD_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
              style={{ backgroundColor: c }}
              className={`h-5 w-5 rounded-full ring-offset-2 ring-offset-slate-900 ${
                color === c ? "ring-2 ring-white" : ""
              }`}
            />
          ))}
        </div>
        <button
          type="submit"
          disabled={createBoard.isPending}
          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          Create board
        </button>
      </form>
      {error && <p className="mb-3 text-xs text-rose-400">{error}</p>}

      {isLoading ? (
        <p className="text-xs text-slate-400">Loading boards...</p>
      ) : boards.length === 0 ? (
        <p className="text-xs text-slate-400">
          No boards yet. Create your first board above.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {boards.map((board) => (
            <li
              key={board.id}
              data-testid="board-card"
              style={{ borderTopColor: board.color }}
              className="rounded-lg border border-slate-800 border-t-4 bg-slate-950 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenBoard?.(board)}
                  className="truncate text-left text-sm font-medium text-slate-100 hover:text-sky-300"
                >
                  {board.name}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={board.isFavorite}
                    aria-label={board.isFavorite ? "Unfavorite board" : "Favorite board"}
                    onClick={() =>
                      updateBoard.mutate({
                        boardId: board.id,
                        isFavorite: !board.isFavorite,
                      })
                    }
                    className="rounded p-1 hover:bg-slate-800"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        board.isFavorite
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-500"
                      }`}
                    />
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      aria-label="Delete board"
                      onClick={() => deleteBoard.mutate(board.id)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
