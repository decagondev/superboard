import { useId, useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { authClient, isPlatformAdmin } from "@/lib/auth";
import { showToast } from "@/lib/toast";
import { formatRelativeTime } from "@/lib/relative-time";
import { useWorkspaces } from "@/features/workspaces/hooks/useWorkspaces";
import { signUpSchema } from "@shared/validators/auth";
import { describeUserAgent } from "./describeUserAgent";
import { useChangePassword, useRevokeOtherSessions, useRevokeSession, useSessions, useUpdateName } from "./hooks";

const input = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500 disabled:opacity-60";
const label = "mb-1 block text-xs font-medium text-slate-300";
const card = "rounded-xl border border-slate-800 bg-slate-900/60 p-5";
const primary = "rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60";
const secondary = "rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50";
const alertBox = "rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300";

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

type SessionUser = { name: string; email: string; role?: string | null; createdAt?: string | Date };

function ProfileCard({ user }: { user: SessionUser }) {
  const id = useId();
  const save = useUpdateName();
  const [name, setName] = useState(user.name);
  const [error, setError] = useState<string | null>(null);
  const admin = isPlatformAdmin(user);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = signUpSchema.shape.name.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check your name");
    if (parsed.data === user.name) return;
    try {
      await save.mutateAsync(parsed.data);
      showToast("Name saved", { kind: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <section className={card} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-4 text-base font-semibold text-slate-100">Profile</h3>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor={`${id}-name`} className={label}>Display name</label>
          <input id={`${id}-name`} className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
        </div>
        <div>
          <p className={label}>Email</p>
          <p className="text-sm text-slate-200" data-testid="account-email">{user.email}</p>
          <p className="mt-0.5 text-xs text-slate-500">To change your email, ask an administrator.</p>
        </div>
        <div>
          <p className={label}>Role in this app</p>
          <p className="text-sm text-slate-200">
            <span data-testid="platform-role" className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${admin ? "border-sky-500/40 bg-sky-500/10 text-sky-300" : "border-slate-700 text-slate-300"}`}>{admin ? "Administrator" : "User"}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">This is separate from your role in each workspace, listed below.</p>
        </div>
        {user.createdAt && <p className="text-xs text-slate-500">Member since {new Date(user.createdAt).toLocaleDateString()}.</p>}
        {error && <div role="alert" className={alertBox}>{error}</div>}
        <button type="submit" disabled={save.isPending || name.trim() === user.name} className={primary}>{save.isPending ? "Saving..." : "Save name"}</button>
      </form>
    </section>
  );
}

function PasswordCard() {
  const id = useId();
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!current) return setError("Enter your current password");
    if (next.length < PASSWORD_MIN) return setError(`The new password must be at least ${PASSWORD_MIN} characters`);
    if (next.length > PASSWORD_MAX) return setError(`The new password must be at most ${PASSWORD_MAX} characters`);
    if (next === current) return setError("The new password must be different from the current one");
    if (next !== confirm) return setError("The new passwords do not match");
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      showToast("Password changed. Your other devices have been signed out.", { kind: "success" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <section className={card} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-1 text-base font-semibold text-slate-100">Change password</h3>
      <p className="mb-4 text-xs text-slate-400">You will stay signed in here; every other device is signed out.</p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor={`${id}-cur`} className={label}>Current password</label>
          <input id={`${id}-cur`} type={show ? "text" : "password"} className={input} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </div>
        <div>
          <label htmlFor={`${id}-new`} className={label}>New password</label>
          <input id={`${id}-new`} type={show ? "text" : "password"} className={input} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" aria-describedby={`${id}-hint`} />
          <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">At least {PASSWORD_MIN} characters.</p>
        </div>
        <div>
          <label htmlFor={`${id}-conf`} className={label}>Confirm new password</label>
          <input id={`${id}-conf`} type={show ? "text" : "password"} className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
        </label>
        {error && <div role="alert" className={alertBox}>{error}</div>}
        <button type="submit" disabled={change.isPending} className={primary}>{change.isPending ? "Changing..." : "Change password"}</button>
      </form>
    </section>
  );
}

function WorkspacesCard() {
  const id = useId();
  const { data, isLoading } = useWorkspaces();
  const list = data?.workspaces ?? [];
  return (
    <section className={card} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-3 text-base font-semibold text-slate-100">My workspaces</h3>
      {isLoading ? (
        <p role="status" className="text-sm text-slate-400">Loading...</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-slate-400">You are not in any workspace yet.</p>
      ) : (
        <ul className="divide-y divide-slate-800">
          {list.map((w) => (
            <li key={w.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-slate-200">{w.name}</span>
              <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300 uppercase">{w.role === "admin" ? "Workspace admin" : "Member"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SessionsCard({ currentSessionId }: { currentSessionId: string | null }) {
  const id = useId();
  const { data, isLoading, isError, error } = useSessions();
  const revokeOthers = useRevokeOtherSessions();
  const revoke = useRevokeSession();
  const sessions = [...(data ?? [])].sort((a, b) => (a.id === currentSessionId ? -1 : b.id === currentSessionId ? 1 : +new Date(b.createdAt) - +new Date(a.createdAt)));
  const others = sessions.filter((s) => s.id !== currentSessionId).length;

  async function run(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      showToast(ok, { kind: "success" });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  return (
    <section className={card} aria-labelledby={`${id}-h`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-h`} className="text-base font-semibold text-slate-100">Where you are signed in</h3>
        <button type="button" className={secondary} disabled={others === 0 || revokeOthers.isPending} onClick={() => void run(() => revokeOthers.mutateAsync(), "Signed out of your other devices")}>
          Sign out other devices
        </button>
      </div>
      {isLoading && <p role="status" className="text-sm text-slate-400">Loading...</p>}
      {isError && <p role="alert" className="text-sm text-rose-300">{error instanceof Error ? error.message : "Could not load your sessions"}</p>}
      <ul className="divide-y divide-slate-800">
        {sessions.map((s) => {
          const here = s.id === currentSessionId;
          const device = describeUserAgent(s.userAgent);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <div>
                <p className="text-slate-200">
                  {device}
                  {here && <span className="ml-2 rounded-full border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 uppercase">This device</span>}
                </p>
                <p className="text-xs text-slate-500">Signed in {formatRelativeTime(new Date(s.createdAt).toISOString())}{s.ipAddress ? ` · ${s.ipAddress}` : ""}</p>
              </div>
              {!here && (
                <button type="button" className={secondary} disabled={revoke.isPending} aria-label={`Sign out ${device}`} onClick={() => void run(() => revoke.mutateAsync(s.token), "Signed out that device")}>
                  Sign out
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AccountPage({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const { data: session } = authClient.useSession();
  if (!session?.user) return null; // the app shows the sign-in screen when the session ends
  const user = session.user as unknown as SessionUser;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Account</h2>
          <p className="mt-1 text-sm text-slate-400">Your profile, password and the devices you are signed in on.</p>
        </div>
        {onOpenAdmin && isPlatformAdmin(user) && (
          <button type="button" onClick={onOpenAdmin} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Open Administration
          </button>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileCard key={user.name} user={user} />
        <PasswordCard />
        <WorkspacesCard />
        <SessionsCard currentSessionId={(session.session as { id?: string } | undefined)?.id ?? null} />
      </div>
      <div className="mt-6">
        <button type="button" onClick={() => void authClient.signOut()} className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800">
          Sign out
        </button>
      </div>
    </div>
  );
}
