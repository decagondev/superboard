import { useState, type FormEvent } from "react";
import { Building2, Check, ChevronDown, Inbox, Plus, ShieldCheck, Star } from "lucide-react";
import { useCreateWorkspace } from "../hooks/useWorkspaces";

export type WorkspaceSummary = {
  id: string;
  name: string;
  role: "admin" | "member";
};

export type FavoriteBoard = {
  id: string;
  name: string;
  color: string;
};

type SidebarProps = {
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  onSelectWorkspace: (workspaceId: string) => void;
  favoriteBoards?: FavoriteBoard[];
  onOpenMyTasks?: () => void;
  myTasksActive?: boolean;
  /** Only passed for platform admins: shows the Administration link. */
  onOpenAdmin?: () => void;
  adminActive?: boolean;
};

export function Sidebar({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  favoriteBoards = [],
  onOpenMyTasks,
  myTasksActive = false,
  onOpenAdmin,
  adminActive = false,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const createWorkspace = useCreateWorkspace();

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const res = await createWorkspace.mutateAsync(trimmed);
    setName("");
    setCreating(false);
    onSelectWorkspace(res.workspace.id);
  }

  return (
    <aside className="w-full shrink-0 border-b border-slate-800 bg-slate-900/60 p-4 md:w-64 md:border-r md:border-b-0">
      {onOpenMyTasks && (
        <button
          type="button"
          onClick={onOpenMyTasks}
          aria-current={myTasksActive ? "page" : undefined}
          className={`mb-4 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
            myTasksActive
              ? "bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/40"
              : "text-slate-300 hover:bg-slate-800/70"
          }`}
        >
          <Inbox className="h-4 w-4" />
          My Tasks
        </button>
      )}
      {onOpenAdmin && (
        <button
          type="button"
          onClick={onOpenAdmin}
          aria-current={adminActive ? "page" : undefined}
          className={`mb-4 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
            adminActive
              ? "bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/40"
              : "text-slate-300 hover:bg-slate-800/70"
          }`}
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Administration
        </button>
      )}

      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Workspaces
        </span>
        <button
          type="button"
          onClick={() => setCreating((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300 hover:border-sky-500 hover:text-white"
          title="New workspace"
        >
          <Plus className="h-3.5 w-3.5" />
          New
        </button>
      </div>

      {activeWorkspace && (
        <div className="mb-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 truncate">
            <Building2 className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="truncate font-medium text-slate-100">
              {activeWorkspace.name}
            </span>
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        </div>
      )}

      {creating && (
        <form onSubmit={handleCreate} className="mb-3 space-y-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Engineering Team"
            autoFocus
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={createWorkspace.isPending}
              className="flex-1 rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
            >
              {createWorkspace.isPending ? "Saving..." : "Create"}
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <nav className="space-y-1">
        {workspaces.map((ws) => {
          const isActive = ws.id === (activeWorkspace?.id ?? null);
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => onSelectWorkspace(ws.id)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                isActive
                  ? "bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/40"
                  : "text-slate-300 hover:bg-slate-800/70"
              }`}
            >
              <span className="truncate font-medium">{ws.name}</span>
              <span className="ml-2 flex items-center gap-1.5">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {ws.role}
                </span>
                {isActive && <Check className="h-3.5 w-3.5 text-sky-400" />}
              </span>
            </button>
          );
        })}
      </nav>

      {favoriteBoards.length > 0 && (
        <div className="mt-5" data-testid="favorite-boards">
          <span className="mb-2 flex items-center gap-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            Starred boards
          </span>
          <ul className="space-y-1">
            {favoriteBoards.map((board) => (
              <li
                key={board.id}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: board.color }}
                />
                <span className="truncate">{board.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
