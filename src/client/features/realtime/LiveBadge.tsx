import type { ConnectionStatus } from "./realtime";

const LABEL: Record<ConnectionStatus, { text: string; dot: string }> = {
  connecting: { text: "Connecting…", dot: "bg-amber-400" },
  open: { text: "Live", dot: "bg-emerald-400" },
  reconnecting: { text: "Reconnecting…", dot: "bg-amber-400" },
  closed: { text: "Offline", dot: "bg-slate-500" },
};

export function LiveBadge({ status, online }: { status: ConnectionStatus; online: number }) {
  const { text, dot } = LABEL[status];
  return (
    <span
      data-testid="live-badge"
      role="status"
      aria-live="polite"
      title={status === "open" ? "Changes from teammates appear automatically" : "Changes may not appear until you refresh"}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {text}
      {status === "open" && online > 1 && <span className="text-slate-500">· {online} online</span>}
    </span>
  );
}
