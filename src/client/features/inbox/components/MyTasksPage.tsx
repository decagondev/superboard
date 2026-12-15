import { useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { TaskDrawerContainer } from "@/features/tasks/components/TaskDrawerContainer";
import { useSearchParam } from "@/lib/url-state";
import { useMyTasks, type InboxItem } from "../hooks/useMyTasks";
import { InboxList } from "./InboxList";

type Selected = { taskId: string; boardId: string; workspaceId: string };

/**
 * Cross-board inbox. The open task is remembered in state (not derived from the inbox), so
 * completing or reassigning it inside the drawer does not make the drawer vanish mid-edit,
 * and the list underneath stays exactly where the user left it.
 */
export function MyTasksPage() {
  const { data, isLoading, isError } = useMyTasks(true);
  const [taskParam, setTaskParam] = useSearchParam("task");
  const [selected, setSelected] = useState<Selected | null>(null);

  // Restore the drawer from a shared/refreshed `?task=` once the inbox has loaded.
  useEffect(() => {
    if (!taskParam || selected || !data) return;
    const item = Object.values(data.groups)
      .flat()
      .find((i) => i.id === taskParam);
    if (item) setSelected({ taskId: item.id, boardId: item.boardId, workspaceId: item.workspaceId });
    else setTaskParam(null, { replace: true });
  }, [taskParam, selected, data, setTaskParam]);

  // Browser back/forward removed the param -> close the drawer.
  useEffect(() => {
    if (!taskParam && selected) setSelected(null);
  }, [taskParam, selected]);

  function open(item: InboxItem) {
    setSelected({ taskId: item.id, boardId: item.boardId, workspaceId: item.workspaceId });
    setTaskParam(item.id);
  }

  function close() {
    setSelected(null);
    setTaskParam(null, { replace: true });
  }

  return (
    <section aria-label="My tasks">
      <div className="mb-4 flex items-center gap-2">
        <Inbox className="h-5 w-5 text-sky-400" />
        <h3 className="text-lg font-semibold text-slate-100">My Tasks</h3>
        {data && <span className="text-xs text-slate-500">{data.total} open</span>}
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-400">Loading your tasks…</p>
      ) : isError || !data ? (
        <p className="text-sm text-rose-400">Couldn&apos;t load your tasks. Please refresh.</p>
      ) : (
        <InboxList data={data} onOpen={open} selectedId={selected?.taskId ?? null} />
      )}

      {selected && (
        <TaskDrawerContainer
          workspaceId={selected.workspaceId}
          boardId={selected.boardId}
          taskId={selected.taskId}
          onClose={close}
        />
      )}
    </section>
  );
}
