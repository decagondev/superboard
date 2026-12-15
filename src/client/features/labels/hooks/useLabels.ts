import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export type LabelItem = {
  id: string;
  boardId: string;
  name: string;
  color: string;
};

export function useLabels(boardId: string | null) {
  return useQuery({
    queryKey: ["labels", boardId],
    enabled: Boolean(boardId),
    queryFn: async (): Promise<{ labels: LabelItem[] }> => {
      const res = await api.api.labels.$get({ query: { boardId: boardId! } });
      if (!res.ok) throw new Error("Failed to load labels");
      const json = await res.json();
      return {
        labels: json.labels.map((l) => ({
          id: l.id,
          boardId: l.boardId,
          name: l.name,
          color: l.color,
        })),
      };
    },
  });
}

async function errorMessage(res: Response, fallback: string) {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

export function useCreateLabel(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: string }) => {
      const res = await api.api.labels.$post({ json: { boardId: boardId!, ...input } });
      if (!res.ok) throw new Error(await errorMessage(res, "Failed to create label"));
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["labels", boardId] });
    },
  });
}

export function useUpdateLabel(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { labelId: string; name?: string; color?: string }) => {
      const { labelId, ...json } = input;
      const res = await api.api.labels[":labelId"].$patch({ param: { labelId }, json });
      if (!res.ok) throw new Error(await errorMessage(res, "Failed to update label"));
      return res.json();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["labels", boardId] });
    },
  });
}

export function useDeleteLabel(boardId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (labelId: string) => {
      const res = await api.api.labels[":labelId"].$delete({ param: { labelId } });
      if (!res.ok) throw new Error("Failed to delete label");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["labels", boardId] });
      // assignments cascade server-side, so refresh the cards too
      void queryClient.invalidateQueries({ queryKey: ["tasks", boardId] });
    },
  });
}
