import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { formatBytes } from "@shared/validators/attachment";
import { showToast } from "@/lib/toast";
import { useDeleteUser, useUserImpact } from "./hooks";
import type { AdminUser } from "./UserFormDialog";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The last thing an admin reads before deleting someone: exactly what goes with them, and a typed confirmation. */
export function DeleteUserDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const id = useId();
  const { data, isLoading, isError, error: loadError } = useUserImpact(user.id);
  const del = useDeleteUser();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const confirmed = typed.trim().toLowerCase() === user.email;
  const impact = data?.impact;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!confirmed) return;
    setError(null);
    try {
      const res = await del.mutateAsync({ id: user.id, confirmEmail: user.email });
      showToast(`Deleted ${user.name}${res.filesPurged ? ` and ${plural(res.filesPurged, "file")}` : ""}`, { kind: "success" });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <Modal title={`Delete ${user.name}?`} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-300">This cannot be undone. Deleting <strong className="text-slate-100">{user.email}</strong> permanently removes:</p>
        {isLoading && <p role="status" className="text-sm text-slate-400">Checking what this would delete...</p>}
        {isError && <p role="alert" className="text-sm text-rose-300">{loadError instanceof Error ? loadError.message : "Could not load the impact."}</p>}
        {impact && (
          <ul className="space-y-2 text-sm text-slate-300" data-testid="impact">
            {impact.ownedWorkspaces.length === 0 ? (
              <li>Their account, sign-in and sessions (they own no workspaces).</li>
            ) : (
              <li>
                <strong className="text-rose-300">{plural(impact.ownedWorkspaces.length, "workspace")} they own, with everything in {impact.ownedWorkspaces.length === 1 ? "it" : "them"}:</strong>
                <ul className="mt-1 space-y-1 pl-4">
                  {impact.ownedWorkspaces.map((w) => (
                    <li key={w.id} className="list-disc">
                      {w.name}: {plural(w.boards, "board")}, {plural(w.tasks, "task")}
                      {w.otherMembers > 0 && <span className="font-medium text-amber-300"> and {plural(w.otherMembers, "other member")} who will lose access</span>}
                    </li>
                  ))}
                </ul>
              </li>
            )}
            {impact.otherMemberships > 0 && <li>Their membership of {plural(impact.otherMemberships, "other workspace")} (they just leave).</li>}
            {impact.commentsAuthored > 0 && <li>{plural(impact.commentsAuthored, "comment")} they wrote.</li>}
            {impact.filesUploaded.count > 0 && <li>{plural(impact.filesUploaded.count, "file")} they uploaded ({formatBytes(impact.filesUploaded.bytes)}), which are erased from storage.</li>}
            {impact.tasksAssigned > 0 && <li>{plural(impact.tasksAssigned, "task")} assigned to them become unassigned (the tasks stay).</li>}
          </ul>
        )}
        <div>
          <label htmlFor={`${id}-confirm`} className="mb-1 block text-xs font-medium text-slate-300">
            Type <span className="font-mono text-slate-100">{user.email}</span> to confirm
          </label>
          <input id={`${id}-confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-rose-500" />
        </div>
        {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800">Cancel</button>
          <button type="submit" disabled={!confirmed || !impact || del.isPending} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50">
            {del.isPending ? "Deleting..." : "Delete permanently"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
