import { useEffect } from "react";
import { ShieldAlert } from "lucide-react";
import { setSearchParam, useSearchParam } from "@/lib/url-state";
import { AuditPanel } from "./AuditPanel";
import { OverviewPanel } from "./OverviewPanel";
import { SettingsPanel } from "./SettingsPanel";
import { UsersPanel } from "./UsersPanel";

export const ADMIN_TABS = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "Users" },
  { id: "settings", label: "Settings" },
  { id: "audit", label: "Audit log" },
] as const;
type TabId = (typeof ADMIN_TABS)[number]["id"];
const isTab = (v: string | null): v is TabId => ADMIN_TABS.some((t) => t.id === v);

/** Shown to a signed-in user who opens the admin area without being an administrator. */
export function NotAuthorized() {
  return (
    <div role="alert" className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center">
      <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-amber-300" aria-hidden="true" />
      <h2 className="text-lg font-semibold text-slate-100">Administrators only</h2>
      <p className="mt-1 text-sm text-slate-400">Your account does not have access to the administration area. If you think it should, ask an administrator.</p>
    </div>
  );
}

export function AdminDashboard({ currentUserId }: { currentUserId: string }) {
  const [tabParam] = useSearchParam("tab");
  const tab: TabId = isTab(tabParam) ? tabParam : "overview";
  // A bad ?tab= falls back to the overview without leaving a broken URL behind.
  useEffect(() => {
    if (tabParam !== null && !isTab(tabParam)) setSearchParam("tab", null, { replace: true });
  }, [tabParam]);

  return (
    <div>
      <div className="mb-5">
        <h2 className="text-xl font-semibold text-slate-100">Administration</h2>
        <p className="mt-1 text-sm text-slate-400">Manage users and app settings. Everything here is recorded in the audit log.</p>
      </div>
      <nav aria-label="Administration sections" className="mb-6 flex flex-wrap gap-1 border-b border-slate-800">
        {ADMIN_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={t.id === tab ? "page" : undefined}
            onClick={() => setSearchParam("tab", t.id === "overview" ? null : t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${t.id === tab ? "border-sky-500 text-sky-200" : "border-transparent text-slate-400 hover:text-slate-200"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tab === "overview" && <OverviewPanel onOpenSettings={() => setSearchParam("tab", "settings")} />}
      {tab === "users" && <UsersPanel currentUserId={currentUserId} />}
      {tab === "settings" && <SettingsPanel />}
      {tab === "audit" && <AuditPanel />}
    </div>
  );
}
