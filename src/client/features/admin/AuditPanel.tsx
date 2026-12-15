import { useId, useState } from "react";
import { useAdminAudit } from "./hooks";

const LABELS: Record<string, string> = {
  "user.create": "Created a user",
  "user.update": "Edited a user",
  "user.disable": "Disabled a user",
  "user.enable": "Enabled a user",
  "user.password_reset": "Reset a password",
  "user.delete": "Deleted a user",
  "settings.update": "Changed a setting",
};

/** A short, human summary of what an entry changed. Never shows more than the log itself holds. */
export function describeDetails(details: Record<string, unknown> | null): string {
  if (!details) return "";
  const changes = details.changes as Record<string, { from: unknown; to: unknown }> | undefined;
  if (changes) return Object.entries(changes).map(([k, v]) => `${k}: ${String(v.from)} → ${String(v.to)}`).join(", ");
  const parts: string[] = [];
  if (details.role) parts.push(`role ${String(details.role)}`);
  if (Array.isArray(details.workspacesDeleted) && details.workspacesDeleted.length) parts.push(`workspaces deleted: ${details.workspacesDeleted.join(", ")}`);
  if (typeof details.filesPurged === "number" && details.filesPurged > 0) parts.push(`${details.filesPurged} file${details.filesPurged === 1 ? "" : "s"} erased`);
  return parts.join("; ");
}

export function AuditPanel() {
  const id = useId();
  const [offset, setOffset] = useState(0);
  const limit = 25;
  const { data, isLoading, isError, error } = useAdminAudit(offset, limit);
  const total = data?.total ?? 0;
  const to = Math.min(offset + limit, total);
  const btn = "rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <section aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-1 text-base font-semibold text-slate-100">Audit log</h3>
      <p className="mb-4 text-xs text-slate-400">Everything an administrator has done, newest first. Entries cannot be edited or deleted.</p>
      {isError && <p role="alert" className="mb-3 text-sm text-rose-300">{error instanceof Error ? error.message : "Could not load the audit log"}</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-800" tabIndex={0} role="region" aria-label="Audit log table">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <caption className="sr-only">Administrator actions, newest first</caption>
          <thead className="bg-slate-900 text-slate-400">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">When</th>
              <th scope="col" className="px-3 py-2 font-medium">Who</th>
              <th scope="col" className="px-3 py-2 font-medium">What</th>
              <th scope="col" className="px-3 py-2 font-medium">Account</th>
              <th scope="col" className="px-3 py-2 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400" role="status">Loading...</td></tr>}
            {!isLoading && (data?.entries.length ?? 0) === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">Nothing has been logged yet.</td></tr>}
            {data?.entries.map((e) => (
              <tr key={e.id}>
                <td className="px-3 py-2 whitespace-nowrap text-slate-300">{new Date(e.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2">{e.actorEmail}</td>
                <td className="px-3 py-2 text-slate-100">{LABELS[e.action] ?? e.action}</td>
                <td className="px-3 py-2">{e.targetEmail ?? <span className="text-slate-500">–</span>}</td>
                <td className="px-3 py-2 text-slate-400">{describeDetails(e.details as Record<string, unknown> | null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span role="status" aria-live="polite">{total === 0 ? "No entries" : `Showing ${offset + 1}–${to} of ${total}`}</span>
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</button>
          <button type="button" className={btn} disabled={to >= total} onClick={() => setOffset(offset + limit)}>Next</button>
        </div>
      </div>
    </section>
  );
}
