import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { createUserSchema, updateUserSchema } from "@shared/validators/admin";
import { showToast } from "@/lib/toast";
import { generatePassword } from "./generatePassword";
import { useCreateUser, useUpdateUser } from "./hooks";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  disabled: boolean;
  workspaceCount: number;
  createdAt: string | Date;
};

const input = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500 disabled:opacity-60";
const label = "mb-1 block text-xs font-medium text-slate-300";

/** A password the admin must hand over, shown once with a copy button. Never stored by the client. */
function HandOver({ email, password, onDone }: { email: string; password: string; onDone: () => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        Give <strong className="text-slate-100">{email}</strong> this password. The app sends no email, and this is the only time it is shown.
      </p>
      <div className="flex items-center gap-2">
        <code data-testid="handover-password" className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-sky-200 select-all">
          {password}
        </code>
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(password).then(() => showToast("Password copied", { kind: "success" }))}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          Copy
        </button>
      </div>
      <p className="text-xs text-slate-400">Ask them to change it on their Account page after signing in.</p>
      <div className="flex justify-end">
        <button type="button" onClick={onDone} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500">
          Done
        </button>
      </div>
    </div>
  );
}

export function UserFormDialog({ user, currentUserId, onClose }: { user?: AdminUser; currentUserId: string; onClose: () => void }) {
  const id = useId();
  const editing = Boolean(user);
  const isSelf = user?.id === currentUserId;
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<"user" | "admin">(user?.role ?? "user");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const create = useCreateUser();
  const update = useUpdateUser();
  const busy = create.isPending || update.isPending;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (user) {
        const changes: Record<string, string> = {};
        if (name !== user.name) changes.name = name;
        if (email.trim().toLowerCase() !== user.email) changes.email = email;
        if (role !== user.role) changes.role = role;
        const parsed = updateUserSchema.safeParse(changes);
        if (Object.keys(changes).length === 0) return onClose(); // nothing to save
        if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the details");
        await update.mutateAsync({ id: user.id, ...parsed.data });
        showToast("Changes saved", { kind: "success" });
        onClose();
      } else {
        const parsed = createUserSchema.safeParse({ name, email, role, password });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the details");
        await create.mutateAsync(parsed.data);
        setCreated({ email: parsed.data.email, password: parsed.data.password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (created) {
    return (
      <Modal title="User created" onClose={onClose}>
        <HandOver email={created.email} password={created.password} onDone={onClose} />
      </Modal>
    );
  }

  return (
    <Modal title={editing ? `Edit ${user!.name}` : "Add a user"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor={`${id}-name`} className={label}>Name</label>
          <input id={`${id}-name`} className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${id}-email`} className={label}>Email</label>
          <input id={`${id}-email`} type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </div>
        <div>
          <label htmlFor={`${id}-role`} className={label}>Role</label>
          <select id={`${id}-role`} className={input} value={role} onChange={(e) => setRole(e.target.value as "user" | "admin")} disabled={isSelf} aria-describedby={isSelf ? `${id}-role-note` : undefined}>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          {isSelf && (
            <p id={`${id}-role-note`} className="mt-1 text-xs text-slate-400">You cannot change your own role; ask another administrator.</p>
          )}
        </div>
        {!editing && (
          <div>
            <label htmlFor={`${id}-password`} className={label}>Initial password</label>
            <div className="flex gap-2">
              <input
                id={`${id}-password`}
                type={showPassword ? "text" : "password"}
                className={input}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                aria-describedby={`${id}-password-note`}
              />
              <button
                type="button"
                onClick={() => {
                  setPassword(generatePassword());
                  setShowPassword(true);
                }}
                className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:bg-slate-800"
              >
                Generate
              </button>
            </div>
            <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
              <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} /> Show password
            </label>
            <p id={`${id}-password-note`} className="mt-1 text-xs text-slate-400">At least 8 characters. You hand it to them; no email is sent.</p>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60">
            {busy ? "Saving..." : editing ? "Save changes" : "Create user"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
