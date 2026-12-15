import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { nanoid } from "nanoid";
import { api } from "@/lib/api";
import { optimisticMutationOptions } from "@/lib/optimistic";
import { MY_TASKS_KEY } from "@/features/inbox/hooks/useMyTasks";
import { getPositionBetween } from "@shared/utils/fractional-index";
import type { TaskPriority } from "@shared/validators/board";
import { applyMove, type MoveResult } from "../lib/move";

export type TaskItem = {
  id: string;
  boardId: string;
  listId: string;
  parentTaskId: string | null;
  labelIds: string[];
  assigneeId: string | null;
  title: string;
  position: number;
  isCompleted: boolean;
  description: string | null;
  priority: TaskPriority;
  /** ISO timestamp at UTC midnight, or null. */
  dueDate: string | null;
};

export type TaskPatch = {
  title?: string;
  isCompleted?: boolean;
  description?: string | null;
  priority?: TaskPriority;
  /** `YYYY-MM-DD` or null to clear. */
  dueDate?: string | null;
  assigneeId?: string | null;
};

type TasksData = { tasks: TaskItem[] };

const tasksKey = (boardId: string | null) => ["tasks", boardId] as const;

export function useTasks(boardId: string | null) {
  return useQuery({
    queryKey: tasksKey(boardId),
    enabled: Boolean(boardId),
    queryFn: async (): Promise<TasksData> => {
      const res = await api.api.tasks.$get({ query: { boardId: boardId! } });
      if (!res.ok) throw new Error("Failed to load tasks");
      const json = await res.json();
      return {
        tasks: json.tasks.map((t) => ({
          id: t.id,
          boardId: t.boardId,
          listId: t.listId,
          parentTaskId: t.parentTaskId,
          labelIds: t.labelIds,
          assigneeId: t.assigneeId,
          title: t.title,
          position: t.position,
          isCompleted: t.isCompleted,
          description: t.description,
          priority: t.priority,
          dueDate: t.dueDate,
        })),
      };
    },
  });
}

/** Task-cache flavour of the shared optimistic options (RISK-04). */
export function optimisticTaskOptions<TVars, TResult>(
  queryClient: QueryClient,
  boardId: string | null,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (tasks: TaskItem[], vars: TVars) => TaskItem[],
  errorMessage: string
) {
  return optimisticMutationOptions<TasksData, TVars, TResult>(
    queryClient,
    tasksKey(boardId),
    mutationFn,
    (data, vars) => ({ tasks: apply(data.tasks, vars) }),
    { tasks: [] },
    errorMessage,
    [MY_TASKS_KEY]
  );
}

function useOptimisticTaskMutation<TVars, TResult>(
  boardId: string | null,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (tasks: TaskItem[], vars: TVars) => TaskItem[],
  errorMessage: string
) {
  const queryClient = useQueryClient();
  return useMutation(
    optimisticTaskOptions(queryClient, boardId, mutationFn, apply, errorMessage)
  );
}

/** Client-generated NanoID + position so the card renders instantly. */
export function useCreateTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (input: TaskItem) => {
      const res = await api.api.tasks.$post({
        json: {
          id: input.id,
          boardId: input.boardId,
          listId: input.listId,
          parentTaskId: input.parentTaskId,
          title: input.title,
          position: input.position,
        },
      });
      if (!res.ok) throw new Error("Failed to create task");
      return res.json();
    },
    (tasks, input) => [...tasks, input],
    "Couldn't add the card. It has been removed."
  );
}

export function buildNewTask(
  boardId: string,
  listId: string,
  title: string,
  existing: TaskItem[],
  parentTaskId: string | null = null
): TaskItem {
  const inList = existing.filter(
    (t) => t.listId === listId && (t.parentTaskId ?? null) === parentTaskId
  );
  const last = inList.length ? Math.max(...inList.map((t) => t.position)) : null;
  return {
    id: nanoid(),
    boardId,
    listId,
    parentTaskId,
    labelIds: [],
    assigneeId: null,
    title,
    position: getPositionBetween(last, null),
    isCompleted: false,
    description: null,
    priority: "medium",
    dueDate: null,
  };
}

export function useToggleTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (input: { taskId: string; isCompleted: boolean }) => {
      const res = await api.api.tasks[":taskId"].$patch({
        param: { taskId: input.taskId },
        json: { isCompleted: input.isCompleted },
      });
      if (!res.ok) throw new Error("Failed to update task");
      return res.json();
    },
    (tasks, input) =>
      tasks.map((t) =>
        t.id === input.taskId ? { ...t, isCompleted: input.isCompleted } : t
      ),
    "Couldn't update the card. The change was reverted."
  );
}

/** Applies a patch to the cached task exactly as the server will store it. */
export function applyTaskPatch(task: TaskItem, patch: TaskPatch): TaskItem {
  const next: TaskItem = { ...task };
  if (patch.title !== undefined) next.title = patch.title.trim();
  if (patch.isCompleted !== undefined) next.isCompleted = patch.isCompleted;
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.description !== undefined) {
    next.description = patch.description?.trim() ? patch.description : null;
  }
  if (patch.assigneeId !== undefined) next.assigneeId = patch.assigneeId;
  if (patch.dueDate !== undefined) {
    next.dueDate = patch.dueDate ? `${patch.dueDate}T00:00:00.000Z` : null;
  }
  return next;
}

export function useUpdateTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (input: { taskId: string } & TaskPatch) => {
      const { taskId, ...json } = input;
      const res = await api.api.tasks[":taskId"].$patch({ param: { taskId }, json });
      if (!res.ok) throw new Error("Failed to update task");
      return res.json();
    },
    (tasks, { taskId, ...patch }) =>
      tasks.map((t) => (t.id === taskId ? applyTaskPatch(t, patch) : t)),
    "Couldn't save your changes. The task was reverted."
  );
}

export function useSetTaskLabels(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (input: { taskId: string; labelIds: string[] }) => {
      const res = await api.api.tasks[":taskId"].labels.$put({
        param: { taskId: input.taskId },
        json: { labelIds: input.labelIds },
      });
      if (!res.ok) throw new Error("Failed to update labels");
      return res.json();
    },
    (tasks, input) =>
      tasks.map((t) => (t.id === input.taskId ? { ...t, labelIds: [...input.labelIds].sort() } : t)),
    "Couldn't update labels. The change was reverted."
  );
}

export function useDeleteTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (taskId: string) => {
      const res = await api.api.tasks[":taskId"].$delete({ param: { taskId } });
      if (!res.ok) throw new Error("Failed to delete task");
      return res.json();
    },
    (tasks, taskId) =>
      tasks.filter((t) => t.id !== taskId && t.parentTaskId !== taskId),
    "Couldn't delete the card. It has been restored."
  );
}

export function useMoveTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (move: MoveResult) => {
      const res = await api.api.tasks[":taskId"].move.$patch({
        param: { taskId: move.taskId },
        json: {
          targetListId: move.targetListId,
          prevPosition: move.prevPosition,
          nextPosition: move.nextPosition,
        },
      });
      if (!res.ok) throw new Error("Failed to move task");
      return res.json();
    },
    applyMove,
    "Couldn't move the card. It has been put back."
  );
}
