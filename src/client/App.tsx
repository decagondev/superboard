import { useHealth } from "@/features/board/hooks/useHealth";
import { KanbanBoardSkeleton } from "@/features/board/components/KanbanBoardSkeleton";

export function App() {
  const { data, isLoading, isError } = useHealth();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight">TaskFlow</h1>
            <p className="text-xs text-slate-400">
              Cloudflare Workers · Hono RPC · D1 · React
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                isLoading
                  ? "bg-amber-400"
                  : isError
                    ? "bg-rose-500"
                    : "bg-emerald-400"
              }`}
            />
            <span>
              {isLoading
                ? "Checking D1..."
                : isError
                  ? "API / D1 Offline"
                  : `D1 ${data?.db ?? "connected"}`}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold">Walking Skeleton Ready</h2>
          <p className="mt-1 text-sm text-slate-400">
            Bootstrap your GitHub Issues with{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
              ./scripts/github/bootstrap-github.sh
            </code>{" "}
            and start shipping Wave 0 slices.
          </p>
        </div>

        <KanbanBoardSkeleton />
      </main>
    </div>
  );
}
