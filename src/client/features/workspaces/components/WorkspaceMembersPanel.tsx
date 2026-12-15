import { useState, type FormEvent } from "react";
import { Shield, Trash2, UserPlus, Users } from "lucide-react";
import {
  useAcceptInvite,
  useCreateWorkspaceInvite,
  usePendingInvites,
  useRemoveWorkspaceMember,
  useUpdateMemberRole,
  useWorkspaceMembers,
} from "../hooks/useWorkspaces";

type Props = {
  workspaceId: string;
  currentUserRole: "admin" | "member";
};

export function WorkspaceMembersPanel({ workspaceId, currentUserRole }: Props) {
  const { data, isLoading } = useWorkspaceMembers(workspaceId);
  const { data: pendingData } = usePendingInvites(true);
  const createInvite = useCreateWorkspaceInvite(workspaceId);
  const updateRole = useUpdateMemberRole(workspaceId);
  const removeMember = useRemoveWorkspaceMember(workspaceId);
  const acceptInvite = useAcceptInvite();

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [error, setError] = useState<string | null>(null);

  const isAdmin = currentUserRole === "admin";
  const members = data?.members ?? [];
  const invites = data?.invites ?? [];
  const ownerId = data?.ownerId ?? null;
  const pendingForMe = pendingData?.invites ?? [];

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) return;
    try {
      await createInvite.mutateAsync({ email: email.trim(), role });
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite failed");
    }
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Workspace Members ({members.length})
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] text-slate-300">
          <Shield className="h-3 w-3 text-sky-400" />
          Your role: {currentUserRole}
        </span>
      </div>

      {pendingForMe.length > 0 && (
        <div className="mb-4 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
          <p className="mb-2 text-xs font-medium text-sky-200">
            Pending invitations for your account
          </p>
          <div className="space-y-2">
            {pendingForMe.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-md bg-slate-950/70 px-3 py-2 text-xs"
              >
                <span>
                  {inv.workspaceName} ({inv.role})
                </span>
                <button
                  type="button"
                  onClick={() => acceptInvite.mutate(inv.token)}
                  className="rounded bg-sky-600 px-2.5 py-1 font-medium text-white hover:bg-sky-500"
                >
                  Accept
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <form
          onSubmit={handleInvite}
          className="mb-4 flex flex-wrap items-center gap-2"
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teammate@company.com"
            className="min-w-48 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "member" | "admin")}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button
            type="submit"
            disabled={createInvite.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-60"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Invite
          </button>
        </form>
      )}

      {error && (
        <p className="mb-3 text-xs text-rose-400">{error}</p>
      )}

      {isLoading ? (
        <p className="text-xs text-slate-400">Loading members...</p>
      ) : (
        <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950/70">
          {members.map((m) => {
            const isOwner = m.userId === ownerId;
            return (
              <div
                key={m.userId}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-100">
                    {m.name}{" "}
                    {isOwner && (
                      <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                        Owner
                      </span>
                    )}
                  </div>
                  <div className="truncate text-slate-400">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  {isAdmin && !isOwner ? (
                    <select
                      value={m.role}
                      onChange={(e) =>
                        updateRole.mutate({
                          memberUserId: m.userId,
                          role: e.target.value as "admin" | "member",
                        })
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    >
                      <option value="member">member</option>
                      <option value="admin">admin</option>
                    </select>
                  ) : (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {m.role}
                    </span>
                  )}
                  {isAdmin && !isOwner && (
                    <button
                      type="button"
                      onClick={() => removeMember.mutate(m.userId)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                      title="Remove member"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isAdmin && invites.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-medium text-slate-400 uppercase">
            Pending Invites
          </p>
          <div className="space-y-1.5">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300"
              >
                <span>
                  {inv.email} · <span className="text-slate-400">{inv.role}</span>
                </span>
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-sky-300">
                  {inv.token}
                </code>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
