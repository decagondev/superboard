import { useEffect, useState } from "react";
import { useHealth } from "@/features/board/hooks/useHealth";
import { BoardDashboard } from "@/features/boards/components/BoardDashboard";
import { BoardView } from "@/features/lists/components/BoardView";
import { useBoards } from "@/features/boards/hooks/useBoards";
import { AuthScreen } from "@/features/auth/AuthScreen";
import { Sidebar } from "@/features/workspaces/components/Sidebar";
import { MyTasksPage } from "@/features/inbox/components/MyTasksPage";
import { WorkspaceMembersPanel } from "@/features/workspaces/components/WorkspaceMembersPanel";
import { useWorkspaces } from "@/features/workspaces/hooks/useWorkspaces";
import { authClient } from "@/lib/auth";
import { ToastViewport } from "@/lib/toast";
import { setSearchParams, useSearchParam } from "@/lib/url-state";
import { filtersToParams, EMPTY_FILTERS } from "@/features/tasks/lib/filter";

const ACTIVE_WORKSPACE_KEY = "taskflow_active_workspace_id";

export function App() {
  const { data: health, isLoading: healthLoading, isError: healthError } = useHealth();
  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const isAuthenticated = Boolean(session?.user);
  const { data: workspacesData, isLoading: workspacesLoading } =
    useWorkspaces(isAuthenticated);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(() =>
    typeof window !== "undefined" ? window.localStorage.getItem(ACTIVE_WORKSPACE_KEY) : null
  );

  const [openBoardId] = useSearchParam("board");
  const [page] = useSearchParam("page");
  const onMyTasks = page === "my-tasks";

  const workspaces = workspacesData?.workspaces ?? [];
  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  const { data: boardsData } = useBoards(activeWorkspace?.id ?? null);
  const favoriteBoards = (boardsData?.boards ?? []).filter((b) => b.isFavorite);
  const openBoard = openBoardId
    ? (boardsData?.boards ?? []).find((b) => b.id === openBoardId) ?? null
    : null;

  // Drop a stale ?board= id (deleted board, other workspace) once boards have loaded.
  useEffect(() => {
    if (openBoardId && boardsData && !openBoard) {
      setSearchParams({ task: null, board: null, ...filtersToParams(EMPTY_FILTERS) }, { replace: true });
    }
  }, [openBoardId, boardsData, openBoard]);

  function openBoardById(id: string | null) {
    // Filters belong to a board, so they never leak into the next one.
    setSearchParams({ task: null, board: id, page: null, ...filtersToParams(EMPTY_FILTERS) });
  }

  function openMyTasks() {
    setSearchParams({ page: "my-tasks", board: null, task: null, ...filtersToParams(EMPTY_FILTERS) });
  }

  useEffect(() => {
    if (activeWorkspace && activeWorkspace.id !== activeWorkspaceId) {
      setActiveWorkspaceId(activeWorkspace.id);
    }
  }, [activeWorkspace, activeWorkspaceId]);

  function handleSelectWorkspace(id: string) {
    setActiveWorkspaceId(id);
    openBoardById(null);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight">TaskFlow</h1>
            <p className="text-xs text-slate-400">
              Cloudflare Workers · Hono RPC · D1 · React
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  healthLoading
                    ? "bg-amber-400"
                    : healthError
                      ? "bg-rose-500"
                      : "bg-emerald-400"
                }`}
              />
              <span>
                {healthLoading
                  ? "Checking D1..."
                  : healthError
                    ? "API / D1 Offline"
                    : `D1 ${health?.db ?? "connected"}`}
              </span>
            </div>
            {session?.user && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-300">
                  {session.user.name}
                </span>
                <button
                  type="button"
                  onClick={() => authClient.signOut()}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {sessionLoading ? (
        <main className="mx-auto max-w-6xl px-6 py-12 text-center text-sm text-slate-400">
          Loading session...
        </main>
      ) : !session?.user ? (
        <main className="mx-auto w-full max-w-6xl px-6 py-8">
          <AuthScreen />
        </main>
      ) : (
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col md:flex-row">
          <Sidebar
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspace?.id ?? null}
            onSelectWorkspace={handleSelectWorkspace}
            favoriteBoards={favoriteBoards}
            onOpenMyTasks={openMyTasks}
            myTasksActive={onMyTasks}
          />
          <main className="flex-1 px-6 py-8">
            {onMyTasks ? (
              <MyTasksPage />
            ) : (
              <>
            <div className="mb-6">
              <h2 className="text-xl font-semibold">
                {workspacesLoading
                  ? "Loading workspaces..."
                  : activeWorkspace
                    ? activeWorkspace.name
                    : "Your Workspace"}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Active workspace role:{" "}
                <span className="font-medium text-sky-300">
                  {activeWorkspace?.role ?? "admin"}
                </span>
              </p>
            </div>
            {activeWorkspace && !openBoard && (
              <div className="mb-6">
                <WorkspaceMembersPanel
                  workspaceId={activeWorkspace.id}
                  currentUserRole={activeWorkspace.role}
                />
              </div>
            )}
            {activeWorkspace && openBoard && (
              <BoardView
                workspaceId={activeWorkspace.id}
                boardId={openBoard.id}
                boardName={openBoard.name}
                boardColor={openBoard.color}
                onBack={() => openBoardById(null)}
              />
            )}
            {activeWorkspace && !openBoard && (
              <BoardDashboard
                workspaceId={activeWorkspace.id}
                currentUserRole={activeWorkspace.role}
                onOpenBoard={(b) => openBoardById(b.id)}
              />
            )}
              </>
            )}
          </main>
        </div>
      )}
      <ToastViewport />
    </div>
  );
}
