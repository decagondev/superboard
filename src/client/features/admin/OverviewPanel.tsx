import { useId } from "react";
import { formatBytes } from "@shared/validators/attachment";
import { useAdminOverview, useAdminSettings } from "./hooks";

export function OverviewPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const id = useId();
  const { data, isLoading, isError, error } = useAdminOverview();
  const settings = useAdminSettings();
  const open = settings.data?.settings.signupEnabled;
  const cards: [string, string | number, string?][] = data
    ? [
        ["Users", data.users],
        ["Admins", data.admins],
        ["Disabled", data.disabled],
        ["Workspaces", data.workspaces],
        ["Boards", data.boards],
        ["Tasks", data.tasks],
        ["Files", data.attachments, formatBytes(data.attachmentBytes) + " stored"],
      ]
    : [];
  return (
    <section aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-4 text-base font-semibold text-slate-100">Overview</h3>
      {isLoading && <p role="status" className="text-sm text-slate-400">Loading...</p>}
      {isError && <p role="alert" className="text-sm text-rose-300">{error instanceof Error ? error.message : "Could not load the overview"}</p>}
      {data && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {cards.map(([label, value, sub]) => (
            <li key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-2xl font-semibold text-slate-100" data-testid={`stat-${label.toLowerCase()}`}>{value}</p>
              <p className="text-xs text-slate-400">{label}</p>
              {sub && <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>}
            </li>
          ))}
          <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <p className={`text-2xl font-semibold ${open === false ? "text-amber-300" : "text-emerald-300"}`} data-testid="stat-signups">{open === undefined ? "…" : open ? "Open" : "Closed"}</p>
            <p className="text-xs text-slate-400">Public sign-ups</p>
            <button type="button" onClick={onOpenSettings} className="mt-0.5 text-[11px] text-sky-400 underline underline-offset-2 hover:text-sky-300">Change in Settings</button>
          </li>
        </ul>
      )}
    </section>
  );
}
