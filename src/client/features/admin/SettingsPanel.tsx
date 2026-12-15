import { useId, useState } from "react";
import { Modal } from "@/components/Modal";
import { showToast } from "@/lib/toast";
import { formatRelativeTime } from "@/lib/relative-time";
import { useAdminSettings, useUpdateSettings } from "./hooks";

export function SettingsPanel() {
  const id = useId();
  const { data, isLoading, isError, error } = useAdminSettings();
  const update = useUpdateSettings();
  const [confirmClose, setConfirmClose] = useState(false);
  const open = data?.settings.signupEnabled ?? true;
  const meta = data?.meta?.signupEnabled as { updatedAt: string; updatedByName: string | null } | undefined;

  async function set(signupEnabled: boolean) {
    try {
      await update.mutateAsync({ signupEnabled });
      showToast(signupEnabled ? "Sign-ups are open" : "Sign-ups are closed", { kind: "success" });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save the setting");
    }
    setConfirmClose(false);
  }

  return (
    <section aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="mb-4 text-base font-semibold text-slate-100">Settings</h3>
      {isLoading && <p role="status" className="text-sm text-slate-400">Loading settings...</p>}
      {isError && <p role="alert" className="text-sm text-rose-300">{error instanceof Error ? error.message : "Could not load settings"}</p>}
      {data && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p id={`${id}-label`} className="text-sm font-medium text-slate-100">Allow public sign-ups</p>
              <p id={`${id}-desc`} className="mt-1 max-w-prose text-xs text-slate-400">
                When off, nobody can create an account on the sign-in screen, except someone holding a valid workspace invitation for their email. You can always add people yourself under Users.
              </p>
              {meta && <p className="mt-2 text-[11px] text-slate-500">Last changed {formatRelativeTime(new Date(meta.updatedAt).toISOString())}{meta.updatedByName ? ` by ${meta.updatedByName}` : ""}.</p>}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={open}
              aria-labelledby={`${id}-label`}
              aria-describedby={`${id}-desc`}
              disabled={update.isPending}
              onClick={() => (open ? setConfirmClose(true) : void set(true))}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition disabled:opacity-60 ${open ? "border-sky-500 bg-sky-600" : "border-slate-600 bg-slate-800"}`}
            >
              <span aria-hidden="true" className={`inline-block h-4 w-4 rounded-full bg-white transition ${open ? "translate-x-6" : "translate-x-1"}`} />
              <span className="sr-only">{open ? "On" : "Off"}</span>
            </button>
          </div>
          <p className={`mt-3 inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${open ? "border-emerald-500/40 text-emerald-300" : "border-amber-500/40 text-amber-300"}`} data-testid="signup-state">
            Sign-ups are {open ? "open" : "closed"}
          </p>
        </div>
      )}
      {confirmClose && (
        <Modal title="Close sign-ups?" onClose={() => setConfirmClose(false)}>
          <p className="mb-4 text-sm text-slate-300">
            New people will no longer be able to create an account themselves. Existing users are not affected, and anyone with a valid workspace invitation for their email can still sign up.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmClose(false)} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800">Keep open</button>
            <button type="button" onClick={() => void set(false)} disabled={update.isPending} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-60">Close sign-ups</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
