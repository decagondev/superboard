import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useLists(boardId: string | null) {
  return useQuery({
    queryKey: ["lists", boardId],
    enabled: Boolean(boardId),
    queryFn: async () => {
      const res = await api.api.lists.$get({ query: { boardId: boardId! } });
      if (!res.ok) throw new Error("Failed to load lists");
      return res.json();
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
