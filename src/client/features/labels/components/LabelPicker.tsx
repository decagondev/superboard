import { useState, type FormEvent } from "react";
import { Check, Settings2, Trash2 } from "lucide-react";
import type { LabelItem } from "../hooks/useLabels";
import { LabelPill } from "./LabelPill";

export const LABEL_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
] as const;

type Props = {
  labels: LabelItem[];
  selectedIds: string[];
  onToggle: (labelId: string) => void;
  onCreate: (input: { name: string; color: string }) => Promise<unknown>;
  onUpdate: (input: { labelId: string; name?: string; color?: string }) => void;
  onDelete: (labelId: string) => void;
};

export function LabelPicker({ labels, selectedIds, onToggle, onCreate, onUpdate, onDelete }: Props) {
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(LABEL_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await onCreate({ name: trimmed, color });
      setName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create label");
    }
  }

  return (
    <section aria-label="Labels" data-testid="label-picker">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>Labels</span>
        <button
          type="button"
          onClick={() => setManaging((m) => !m)}
          aria-pressed={managing}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-800 hover:text-white"
        >
          <Settings2 className="h-3.5 w-3.5" />
          {managing ? "Done" : "Manage"}
        </button>
      </div>

      {labels.length === 0 && !managing && (
        <p className="text-xs text-slate-500">No labels yet. Use Manage to create one.</p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {labels.map((l) => {
          const selected = selectedIds.includes(l.id);
          return (
            <button
              key={l.id}
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={`Label ${l.name}`}
              onClick={() => onToggle(l.id)}
              className={`flex items-center gap-1 rounded-full ring-offset-1 ring-offset-slate-900 ${
                selected ? "ring-2 ring-white/70" : "opacity-60 hover:opacity-100"
              }`}
            >
              <LabelPill label={l} />
              {selected && <Check className="mr-1 h-3 w-3 text-white" />}
            </button>
          );
        })}
      </div>

      {managing && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-800 bg-slate-950 p-2.5">
          {labels.map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <input
                defaultValue={l.name}
                maxLength={30}
                aria-label={`Rename label ${l.name}`}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next && next !== l.name) onUpdate({ labelId: l.id, name: next });
                  else e.target.value = l.name;
                }}
                className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
              />
              <div className="flex gap-1">
                {LABEL_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Set ${l.name} color ${c}`}
                    onClick={() => onUpdate({ labelId: l.id, color: c })}
                    style={{ backgroundColor: c }}
                    className={`h-3.5 w-3.5 rounded-full ${l.color === c ? "ring-2 ring-white" : ""}`}
                  />
                ))}
              </div>
              <button
                type="button"
                aria-label={`Delete label ${l.name}`}
                onClick={() => onDelete(l.id)}
                className="rounded p-1 text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          <form onSubmit={handleCreate} className="flex items-center gap-2 pt-1">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              placeholder="New label"
              aria-label="New label name"
              className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <div className="flex gap-1" role="radiogroup" aria-label="New label color">
              {LABEL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={`New label color ${c}`}
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-3.5 w-3.5 rounded-full ${color === c ? "ring-2 ring-white" : ""}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="rounded bg-sky-600 px-2 py-1 text-xs font-medium text-white hover:bg-sky-500"
            >
              Add
            </button>
          </form>
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>
      )}
    </section>
  );
}
