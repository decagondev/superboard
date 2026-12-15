import { useEffect, useState } from "react";
import { useHealth } from "@/features/board/hooks/useHealth";
import { BoardDashboard } from "@/features/boards/components/BoardDashboard";
import { BoardView } from "@/features/lists/components/BoardView";
import { useBoards } from "@/features/boards/hooks/useBoards";
import { AuthScreen } from "@/features/auth/AuthScreen";
import { Sidebar } from "@/features/workspaces/components/Sidebar";
import { MyTasksPage } from "@/features/inbox/components/MyTasksPage";
import { AdminDashboard, NotAuthorized, ADMIN_TABS } from "@/features/admin/AdminDashboard";
import { AccountPage } from "@/features/account/AccountPage";
import { WorkspaceMembersPanel } from "@/features/workspaces/components/WorkspaceMembersPanel";
import { useWorkspaces } from "@/features/workspaces/hooks/useWorkspaces";
import { authClient, isPlatformAdmin } from "@/lib/auth";
import { ToastViewport } from "@/lib/toast";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CommandPaletteHost, OPEN_PALETTE_EVENT } from "@/features/palette/CommandPaletteHost";
import { useDocumentTitle } from "@/lib/use-document-title";
import { setSearchParams, useSearchParam } from "@/lib/url-state";
import { filtersToParams, EMPTY_FILTERS } from "@/features/tasks/lib/filter";

const ACTIVE_WORKSPACE_KEY = "superboard_active_workspace_id";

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
  const onAdmin = page === "admin";
  const onAccount = page === "account";
  const [adminTab] = useSearchParam("tab");
  const isAdmin = isPlatformAdmin(session?.user);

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

  const adminTitle = !isAdmin ? "Not authorised" : `Administration${ADMIN_TABS.find((t) => t.id === adminTab && t.id !== "overview") ? ` · ${ADMIN_TABS.find((t) => t.id === adminTab)!.label}` : ""}`;
  useDocumentTitle(openBoard ? openBoard.name : onMyTasks ? "My Tasks" : onAdmin ? adminTitle : onAccount ? "Account" : null);

  function openMyTasks() {
    setSearchParams({ page: "my-tasks", board: null, task: null, ...filtersToParams(EMPTY_FILTERS) });
  }

  function openAccount() {
    setSearchParams({ page: "account", tab: null, board: null, task: null, ...filtersToParams(EMPTY_FILTERS) });
  }

  function openAdmin() {
    setSearchParams({ page: "admin", tab: null, board: null, task: null, ...filtersToParams(EMPTY_FILTERS) });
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
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-sky-600 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to main content
      </a>
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight">Superboard</h1>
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
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
                aria-keyshortcuts="Control+K Meta+K"
                className="hidden items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 sm:flex"
              >
                Search &amp; commands
                <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">Ctrl K</kbd>
              </button>
            )}
            {session?.user && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openAccount}
                  aria-label={`Account: ${session.user.name}`}
                  aria-current={onAccount ? "page" : undefined}
                  className="-mx-1 rounded px-1 text-xs text-slate-300 underline-offset-2 hover:text-slate-100 hover:underline"
                >
                  {session.user.name}
                </button>
                {isPlatformAdmin(session.user) && (
                  <span
                    title="Platform administrator"
                    className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300"
                  >
                    Admin
                  </span>
                )}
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
            onOpenAdmin={isAdmin ? openAdmin : undefined}
            adminActive={onAdmin}
          />
          <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-6 py-8 outline-none">
            <ErrorBoundary variant="section" resetKeys={[openBoardId, onMyTasks, onAdmin, onAccount, activeWorkspace?.id]}>
            {onAccount ? (
              <AccountPage onOpenAdmin={isAdmin ? openAdmin : undefined} />
            ) : onAdmin ? (
              isAdmin ? <AdminDashboard currentUserId={session!.user.id} /> : <NotAuthorized />
            ) : onMyTasks ? (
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
            </ErrorBoundary>
          </main>
        </div>
      )}
      {session?.user && (
        <CommandPaletteHost
          boards={(boardsData?.boards ?? []).map((b) => ({ id: b.id, name: b.name }))}
          openBoard={openBoard ? { id: openBoard.id, name: openBoard.name } : null}
          onGoToBoard={openBoardById}
          onGoToBoards={() => openBoardById(null)}
          onGoToMyTasks={openMyTasks}
          onClearFilters={() =>
            setSearchParams(filtersToParams(EMPTY_FILTERS), { replace: true })
          }
        />
      )}
      <ToastViewport />
    </div>
  );
}
