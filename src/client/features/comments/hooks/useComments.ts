import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { showToast } from "@/lib/toast";

export type CommentItem = {
  id: string;
  taskId: string;
  body: string;
  /** ISO timestamp. */
  createdAt: string;
  authorId: string;
  authorName: string;
};

const commentsKey = (taskId: string | null) => ["comments", taskId] as const;

export function useComments(taskId: string | null) {
  return useQuery({
    queryKey: commentsKey(taskId),
    enabled: Boolean(taskId),
    queryFn: async (): Promise<{ comments: CommentItem[] }> => {
      const res = await api.api.tasks[":taskId"].comments.$get({ param: { taskId: taskId! } });
      if (!res.ok) throw new Error("Failed to load comments");
      const json = await res.json();
      return {
        comments: json.comments.map((c) => ({
          id: c.id,
          taskId: c.taskId,
          body: c.body,
          createdAt: c.createdAt,
          authorId: c.authorId,
          authorName: c.authorName,
        })),
      };
    },
  });
}

export function useAddComment(taskId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const res = await api.api.tasks[":taskId"].comments.$post({
        param: { taskId: taskId! },
        json: { body },
      });
      if (!res.ok) throw new Error("Failed to post comment");
      return res.json();
    },
    onError: () => showToast("Couldn't post your comment. Please try again."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey(taskId) });
    },
  });
}

export function useDeleteComment(taskId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (commentId: string) => {
      const res = await api.api.tasks[":taskId"].comments[":commentId"].$delete({
        param: { taskId: taskId!, commentId },
      });
      if (!res.ok) throw new Error("Failed to delete comment");
      return res.json();
    },
    onError: () => showToast("Couldn't delete the comment."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: commentsKey(taskId) });
    },
  });
}
