import { useHealth } from "@/features/board/hooks/useHealth";
import { KanbanBoardSkeleton } from "@/features/board/components/KanbanBoardSkeleton";
import { AuthScreen } from "@/features/auth/AuthScreen";
import { authClient } from "@/lib/auth";

export function App() {
  const { data: health, isLoading: healthLoading, isError: healthError } = useHealth();
  const { data: session, isPending: sessionLoading } = authClient.useSession();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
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

      <main className="mx-auto max-w-6xl px-6 py-8">
        {sessionLoading ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Loading session...
          </div>
        ) : !session?.user ? (
          <AuthScreen />
        ) : (
          <>
            <div className="mb-6">
              <h2 className="text-xl font-semibold">
                Welcome, {session.user.name}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Authenticated via Better Auth on Cloudflare D1.
              </p>
            </div>
            <KanbanBoardSkeleton />
          </>
        )}
      </main>
    </div>
  );
}
