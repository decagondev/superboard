import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { nanoid } from "nanoid";
import { api } from "@/lib/api";
import { getPositionBetween } from "@shared/utils/fractional-index";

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
 * Optimistic helper (RISK-04): snapshot cache in onMutate, restore in onError,
 * always invalidate in onSettled.
 */
function useOptimisticTaskMutation<TVars, TResult>(
  boardId: string | null,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (tasks: TaskItem[], vars: TVars) => TaskItem[]
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey: tasksKey(boardId) });
      const previous = queryClient.getQueryData<TasksData>(tasksKey(boardId));
      queryClient.setQueryData<TasksData>(tasksKey(boardId), (old) => ({
        tasks: apply(old?.tasks ?? [], vars),
      }));
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(boardId), ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKey(boardId) });
    },
  });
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
    (tasks, input) => [...tasks, input]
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
      )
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
    (tasks, taskId) => tasks.filter((t) => t.id !== taskId)
  );
}
