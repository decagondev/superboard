import { useEffect } from "react";
import { authClient } from "@/lib/auth";
import {
  useCreateLabel,
  useDeleteLabel,
  useLabels,
  useUpdateLabel,
} from "@/features/labels/hooks/useLabels";
import { useLists } from "@/features/lists/hooks/useLists";
import { useWorkspaceMembers } from "@/features/workspaces/hooks/useWorkspaces";
import {
  buildNewTask,
  useCreateTask,
  useDeleteTask,
  useSetTaskLabels,
  useTasks,
  useToggleTask,
  useUpdateTask,
} from "../hooks/useTasks";
import { subtasksOf } from "../lib/subtasks";
import { TaskDrawer } from "./TaskDrawer";

type Props = {
  workspaceId: string;
  boardId: string;
  taskId: string;
  onClose: () => void;
};

/**
 * Self-contained task drawer: loads the task's board data and wires every mutation, so it can be
 * opened from a board, the list/calendar views or the My Tasks inbox with identical behaviour.
 * All hooks share the board's TanStack Query cache, so edits show up everywhere instantly.
 */
export function TaskDrawerContainer({ workspaceId, boardId, taskId, onClose }: Props) {
  const { data: tasksData } = useTasks(boardId);
  const { data: listsData } = useLists(boardId);
  const { data: labelsData } = useLabels(boardId);
  const { data: membersData } = useWorkspaceMembers(workspaceId);
  const { data: session } = authClient.useSession();

  const updateTask = useUpdateTask(boardId);
  const createTask = useCreateTask(boardId);
  const toggleTask = useToggleTask(boardId);
  const deleteTask = useDeleteTask(boardId);
  const setTaskLabels = useSetTaskLabels(boardId);
  const createLabel = useCreateLabel(boardId);
  const updateLabel = useUpdateLabel(boardId);
  const deleteLabel = useDeleteLabel(boardId);

  const allTasks = tasksData?.tasks ?? [];
  const task = allTasks.find((t) => t.id === taskId && !t.parentTaskId) ?? null;

  // A stale or foreign task id (deleted card, shared link) closes the drawer once data has loaded.
  useEffect(() => {
    if (tasksData && !task) onClose();
  }, [tasksData, task, onClose]);

  if (!task) return null;

  return (
    <TaskDrawer
      key={task.id}
      task={task}
      listTitle={listsData?.lists.find((l) => l.id === task.listId)?.title}
      onClose={onClose}
      onUpdate={(patch) => updateTask.mutate({ taskId: task.id, ...patch })}
      subtasks={subtasksOf(allTasks, task.id)}
      onAddSubtask={(title) =>
        createTask.mutate(buildNewTask(boardId, task.listId, title, allTasks, task.id))
      }
      onToggleSubtask={(t) => toggleTask.mutate({ taskId: t.id, isCompleted: !t.isCompleted })}
      onDeleteSubtask={(t) => deleteTask.mutate(t.id)}
      labels={labelsData?.labels ?? []}
      members={membersData?.members ?? []}
      currentUserId={session?.user.id ?? null}
      isWorkspaceAdmin={
        membersData?.members.find((m) => m.userId === session?.user.id)?.role === "admin"
      }
      onToggleLabel={(labelId) =>
        setTaskLabels.mutate({
          taskId: task.id,
          labelIds: task.labelIds.includes(labelId)
            ? task.labelIds.filter((id) => id !== labelId)
            : [...task.labelIds, labelId],
        })
      }
      onCreateLabel={(input) => createLabel.mutateAsync(input)}
      onUpdateLabel={(input) => updateLabel.mutate(input)}
      onDeleteLabel={(id) => deleteLabel.mutate(id)}
    />
  );
}
