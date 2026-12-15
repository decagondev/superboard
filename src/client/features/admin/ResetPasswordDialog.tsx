import { useId, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { resetPasswordSchema } from "@shared/validators/admin";
import { showToast } from "@/lib/toast";
import { generatePassword } from "./generatePassword";
import { useResetPassword } from "./hooks";
import type { AdminUser } from "./UserFormDialog";

export function ResetPasswordDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const id = useId();
  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = resetPasswordSchema.safeParse({ password });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the password");
    try {
      await reset.mutateAsync({ id: user.id, password });
      setDone(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (done) {
    return (
      <Modal title="Password reset" onClose={onClose}>
        <p className="mb-3 text-sm text-slate-300">
          {user.name} has been signed out everywhere. Give <strong className="text-slate-100">{user.email}</strong> this new password:
        </p>
        <div className="mb-3 flex items-center gap-2">
          <code data-testid="handover-password" className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-sky-200 select-all">{done}</code>
          <button type="button" onClick={() => void navigator.clipboard?.writeText(done).then(() => showToast("Password copied", { kind: "success" }))} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800">Copy</button>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500">Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`Reset password for ${user.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <p className="text-xs text-slate-400">Their current password stops working and they are signed out everywhere.</p>
        <div>
          <label htmlFor={`${id}-pw`} className="mb-1 block text-xs font-medium text-slate-300">New password</label>
          <div className="flex gap-2">
            <input id={`${id}-pw`} type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500" />
            <button type="button" onClick={() => { setPassword(generatePassword()); setShow(true); }} className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:bg-slate-800">Generate</button>
          </div>
          <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
          </label>
        </div>
        {error && <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800">Cancel</button>
          <button type="submit" disabled={reset.isPending} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60">{reset.isPending ? "Resetting..." : "Reset password"}</button>
        </div>
      </form>
    </Modal>
  );
}
