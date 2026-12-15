import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Markdown } from "@/components/Markdown";
import { Avatar } from "@/features/members/Avatar";
import { formatRelativeTime } from "@/lib/relative-time";
import type { CommentItem } from "../hooks/useComments";

type Props = {
  comments: CommentItem[];
  currentUserId: string | null;
  loading?: boolean;
  posting?: boolean;
  onAdd: (body: string) => Promise<unknown> | void;
  onDelete: (commentId: string) => void;
};

/** Chronological thread. Only the author sees (and can use) the delete control. */
export function CommentThread({ comments, currentUserId, loading, posting, onAdd, onDelete }: Props) {
  const [draft, setDraft] = useState("");

  async function submit() {
    const body = draft.trim();
    if (!body) return;
    await onAdd(body);
    setDraft("");
  }

  return (
    <section aria-label="Comments" data-testid="comments">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span>Comments</span>
        {comments.length > 0 && <span>{comments.length}</span>}
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Loading comments…</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-slate-500">No comments yet. Start the discussion.</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} data-testid="comment" className="group flex gap-2">
              <Avatar userId={c.authorId} name={c.authorName} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="font-medium text-slate-200">{c.authorName}</span>
                  <time dateTime={c.createdAt} title={new Date(c.createdAt).toLocaleString()} className="text-slate-500">
                    {formatRelativeTime(c.createdAt)}
                  </time>
                  {currentUserId === c.authorId && (
                    <button
                      type="button"
                      aria-label="Delete comment"
                      onClick={() => onDelete(c.id)}
                      className="ml-auto rounded p-0.5 text-slate-600 opacity-0 group-hover:opacity-100 hover:text-rose-400 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-0.5">
                  <Markdown>{c.body}</Markdown>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          maxLength={5000}
          rows={2}
          aria-label="New comment"
          placeholder="Write a comment… (Ctrl+Enter to post)"
          className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-sky-500"
        />
        <div className="mt-1.5 flex justify-end">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={posting || !draft.trim()}
            className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {posting ? "Posting…" : "Comment"}
          </button>
        </div>
      </div>
    </section>
  );
}
