import { useState, type KeyboardEvent } from "react";

type Props = {
  title: string;
  onSave: (title: string) => void;
};

/** Click-to-rename header: saves on blur / Enter, cancels on Escape, ignores empty or unchanged values. */
export function EditableListTitle({ title, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);

  function commit() {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== title) {
      onSave(next);
    } else {
      setDraft(title);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setDraft(title);
      setEditing(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(title);
          setEditing(true);
        }}
        title="Click to rename"
        className="w-full truncate rounded px-1 py-0.5 text-left text-sm font-semibold text-slate-200 hover:bg-slate-800"
      >
        {title}
      </button>
    );
  }

  return (
    <input
      autoFocus
      value={draft}
      maxLength={100}
      aria-label="List title"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={handleKeyDown}
      className="w-full rounded border border-sky-500 bg-slate-950 px-1 py-0.5 text-sm font-semibold text-slate-100 outline-none"
    />
  );
}
