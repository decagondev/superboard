import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { api } from "@/lib/api";
import { optimisticMutationOptions } from "@/lib/optimistic";
import { applyReorder, type Reorder } from "@shared/utils/reorder";

export type ListItem = {
  id: string;
  boardId: string;
  title: string;
  position: number;
};

type ListsData = { lists: ListItem[] };

const listsKey = (boardId: string | null) => ["lists", boardId] as const;

export function useLists(boardId: string | null) {
  return useQuery({
    queryKey: listsKey(boardId),
    enabled: Boolean(boardId),
    queryFn: async (): Promise<ListsData> => {
      const res = await api.api.lists.$get({ query: { boardId: boardId! } });
      if (!res.ok) throw new Error("Failed to load lists");
      const json = await res.json();
      return {
        lists: json.lists.map((l) => ({
          id: l.id,
          boardId: l.boardId,
          title: l.title,
          position: l.position,
        })),
      };
    },
  });
}

export function useCreateList(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => {
      const res = await api.api.lists.$post({ json: { boardId: boardId!, title } });
      if (!res.ok) throw new Error("Failed to create list");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["lists", boardId] });
    },
  });
}

export function useRenameList(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { listId: string; title: string }) => {
      const res = await api.api.lists[":listId"].$patch({
        param: { listId: input.listId },
        json: { title: input.title },
      });
      if (!res.ok) throw new Error("Failed to rename list");
      return res.json();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["lists", boardId] });
    },
  });
}

export function useDeleteList(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (listId: string) => {
      const res = await api.api.lists[":listId"].$delete({ param: { listId } });
      if (!res.ok) throw new Error("Failed to delete list");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["lists", boardId] });
    },
  });
}

/** List-cache flavour of the shared optimistic options (RISK-04). */
export function optimisticListOptions<TVars, TResult>(
  queryClient: QueryClient,
  boardId: string | null,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (lists: ListItem[], vars: TVars) => ListItem[],
  errorMessage: string
) {
  return optimisticMutationOptions<ListsData, TVars, TResult>(
    queryClient,
    listsKey(boardId),
    mutationFn,
    (data, vars) => ({ lists: apply(data.lists, vars) }),
    { lists: [] },
    errorMessage
  );
}

export function useMoveList(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation(
    optimisticListOptions(
      queryClient,
      boardId,
      async (move: Reorder) => {
        const res = await api.api.lists[":listId"].move.$patch({
          param: { listId: move.id },
          json: { prevPosition: move.prevPosition, nextPosition: move.nextPosition },
        });
        if (!res.ok) throw new Error("Failed to move list");
        return res.json();
      },
      applyReorder,
      "Couldn't move the list. It has been put back."
    )
  );
}
