import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type BoardUpdate = {
  name?: string;
  color?: string;
  isFavorite?: boolean;
};

export function useBoards(workspaceId: string | null) {
  return useQuery({
    queryKey: ["boards", workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = await api.api.boards.$get({
        query: { workspaceId: workspaceId! },
      });
      if (!res.ok) throw new Error("Failed to load boards");
      return res.json();
    },
  });
}

export function useCreateBoard(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: string }) => {
      const res = await api.api.boards.$post({
        json: { workspaceId: workspaceId!, ...input },
      });
      if (!res.ok) throw new Error("Failed to create board");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["boards", workspaceId] });
    },
  });
}

export function useUpdateBoard(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { boardId: string } & BoardUpdate) => {
      const { boardId, ...json } = input;
      const res = await api.api.boards[":boardId"].$patch({
        param: { boardId },
        json,
      });
      if (!res.ok) throw new Error("Failed to update board");
      return res.json();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["boards", workspaceId] });
    },
  });
}

export function useDeleteBoard(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (boardId: string) => {
      const res = await api.api.boards[":boardId"].$delete({
        param: { boardId },
      });
      if (!res.ok) throw new Error("Failed to delete board");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["boards", workspaceId] });
    },
  });
}
