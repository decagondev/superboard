import { useEffect, useId, useState } from "react";
import { Plus, Search } from "lucide-react";
import { showToast } from "@/lib/toast";
import { DEFAULT_FILTER, useAdminUsers, useSetDisabled, type UserFilter } from "./hooks";
import { UserFormDialog, type AdminUser } from "./UserFormDialog";
import { ResetPasswordDialog } from "./ResetPasswordDialog";
import { DeleteUserDialog } from "./DeleteUserDialog";

type Dialog = { kind: "create" } | { kind: "edit" | "reset" | "delete"; user: AdminUser } | null;

const btn = "rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40";
const field = "rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500";

export function UsersPanel({ currentUserId }: { currentUserId: string }) {
  const id = useId();
  const [filter, setFilter] = useState<UserFilter>(DEFAULT_FILTER);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const { data, isLoading, isError, error, isFetching } = useAdminUsers(filter);
  const setDisabled = useSetDisabled();

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setFilter((f) => (f.q === search ? f : { ...f, q: search, offset: 0 })), 250);
    return () => clearTimeout(t);
  }, [search]);

  const users = (data?.users ?? []) as AdminUser[];
  const total = data?.total ?? 0;
  const from = total === 0 ? 0 : filter.offset + 1;
  const to = Math.min(filter.offset + filter.limit, total);

  async function toggleDisabled(u: AdminUser) {
    try {
      await setDisabled.mutateAsync({ id: u.id, disabled: !u.disabled });
      showToast(u.disabled ? `${u.name} can sign in again` : `${u.name} is disabled and signed out`, { kind: "success" });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <section aria-labelledby={`${id}-h`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h3 id={`${id}-h`} className="text-base font-semibold text-slate-100">Users</h3>
        <button type="button" onClick={() => setDialog({ kind: "create" })} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add user
        </button>
      </div>

      <div role="search" className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input aria-label="Search users" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" className={`${field} w-full pl-8`} />
        </div>
        <select aria-label="Filter by role" value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value as UserFilter["role"], offset: 0 })} className={field}>
          <option value="">All roles</option>
          <option value="admin">Admins</option>
          <option value="user">Users</option>
        </select>
        <select aria-label="Filter by status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as UserFilter["status"], offset: 0 })} className={field}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>

      {isError && <p role="alert" className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error instanceof Error ? error.message : "Could not load users"}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-800" tabIndex={0} role="region" aria-label="Users table">
        <table className="w-full min-w-[44rem] text-left text-xs">
          <caption className="sr-only">Users, with their role, status and actions</caption>
          <thead className="bg-slate-900 text-slate-400">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">User</th>
              <th scope="col" className="px-3 py-2 font-medium">Role</th>
              <th scope="col" className="px-3 py-2 font-medium">Status</th>
              <th scope="col" className="px-3 py-2 font-medium">Workspaces</th>
              <th scope="col" className="px-3 py-2 font-medium">Joined</th>
              <th scope="col" className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400" role="status">Loading users...</td></tr>
            )}
            {!isLoading && users.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No users match.</td></tr>
            )}
            {users.map((u) => {
              const self = u.id === currentUserId;
              return (
                <tr key={u.id} className={u.disabled ? "bg-slate-900/40 text-slate-400" : ""}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <span className="block font-medium text-slate-100">{u.name}{self && <span className="ml-1.5 text-[10px] text-slate-400">(you)</span>}</span>
                    <span className="block text-slate-400">{u.email}</span>
                  </th>
                  <td className="px-3 py-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${u.role === "admin" ? "border-sky-500/40 bg-sky-500/10 text-sky-300" : "border-slate-700 text-slate-300"}`}>{u.role}</span>
                  </td>
                  <td className="px-3 py-2">
                    <span className={u.disabled ? "text-amber-300" : "text-emerald-300"}>{u.disabled ? "Disabled" : "Active"}</span>
                  </td>
                  <td className="px-3 py-2">{u.workspaceCount}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={btn} onClick={() => setDialog({ kind: "edit", user: u })} aria-label={`Edit ${u.name}`}>Edit</button>
                      <button type="button" className={btn} onClick={() => setDialog({ kind: "reset", user: u })} aria-label={`Reset password for ${u.name}`}>Reset password</button>
                      <button type="button" className={btn} disabled={self || setDisabled.isPending} title={self ? "You cannot disable your own account" : undefined} onClick={() => void toggleDisabled(u)} aria-label={`${u.disabled ? "Enable" : "Disable"} ${u.name}`}>
                        {u.disabled ? "Enable" : "Disable"}
                      </button>
                      <button type="button" className={`${btn} hover:border-rose-500/60 hover:text-rose-300`} disabled={self} title={self ? "You cannot delete your own account" : undefined} onClick={() => setDialog({ kind: "delete", user: u })} aria-label={`Delete ${u.name}`}>Delete</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span role="status" aria-live="polite">{total === 0 ? "No users" : `Showing ${from}–${to} of ${total}`}{isFetching && !isLoading ? " · updating" : ""}</span>
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={filter.offset === 0} onClick={() => setFilter({ ...filter, offset: Math.max(0, filter.offset - filter.limit) })}>Previous</button>
          <button type="button" className={btn} disabled={to >= total} onClick={() => setFilter({ ...filter, offset: filter.offset + filter.limit })}>Next</button>
        </div>
      </div>

      {dialog?.kind === "create" && <UserFormDialog currentUserId={currentUserId} onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <UserFormDialog user={dialog.user} currentUserId={currentUserId} onClose={() => setDialog(null)} />}
      {dialog?.kind === "reset" && <ResetPasswordDialog user={dialog.user} onClose={() => setDialog(null)} />}
      {dialog?.kind === "delete" && <DeleteUserDialog user={dialog.user} onClose={() => setDialog(null)} />}
    </section>
  );
}
