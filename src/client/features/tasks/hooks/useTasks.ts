import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { nanoid } from "nanoid";
import { api } from "@/lib/api";
import { showToast } from "@/lib/toast";
import { getPositionBetween } from "@shared/utils/fractional-index";
import { applyMove, type MoveResult } from "../lib/move";

export type TaskItem = {
  id: string;
  boardId: string;
  listId: string;
  title: string;
  position: number;
  isCompleted: boolean;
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
          title: t.title,
          position: t.position,
          isCompleted: t.isCompleted,
        })),
      };
    },
  });
}

/**
 * Optimistic mutation options (RISK-04): snapshot the cache in onMutate, restore it
 * (and surface a toast) in onError, always invalidate in onSettled.
 */
export function optimisticTaskOptions<TVars, TResult>(
  queryClient: QueryClient,
  boardId: string | null,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (tasks: TaskItem[], vars: TVars) => TaskItem[],
  errorMessage: string
) {
  return {
    mutationFn,
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey: tasksKey(boardId) });
      const previous = queryClient.getQueryData<TasksData>(tasksKey(boardId));
      queryClient.setQueryData<TasksData>(tasksKey(boardId), (old) => ({
        tasks: apply(old?.tasks ?? [], vars),
      }));
      return { previous };
    },
    onError: (
      _err: unknown,
      _vars: TVars,
      ctx: { previous: TasksData | undefined } | undefined
    ) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(boardId), ctx.previous);
      }
      showToast(errorMessage);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKey(boardId) });
    },
  };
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
  existing: TaskItem[]
): TaskItem {
  const inList = existing.filter((t) => t.listId === listId);
  const last = inList.length ? Math.max(...inList.map((t) => t.position)) : null;
  return {
    id: nanoid(),
    boardId,
    listId,
    title,
    position: getPositionBetween(last, null),
    isCompleted: false,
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

export function useDeleteTask(boardId: string | null) {
  return useOptimisticTaskMutation(
    boardId,
    async (taskId: string) => {
      const res = await api.api.tasks[":taskId"].$delete({ param: { taskId } });
      if (!res.ok) throw new Error("Failed to delete task");
      return res.json();
    },
    (tasks, taskId) => tasks.filter((t) => t.id !== taskId),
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
