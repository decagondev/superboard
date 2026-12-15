import { useState, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";

type Props = {
  onAdd: (title: string) => void;
};

/** Inline composer: Enter adds the card and keeps focus for rapid entry; Escape clears. */
export function TaskComposer({ onAdd }: Props) {
  const [title, setTitle] = useState("");

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setTitle("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      setTitle("");
    }
  }

  return (
    <div className="mt-2 flex items-center gap-1.5">
      <Plus className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Add a card..."
        maxLength={200}
        aria-label="New card title"
        className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500 focus:bg-slate-950"
      />
    </div>
  );
}
