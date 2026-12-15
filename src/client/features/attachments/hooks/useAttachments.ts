import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { showToast } from "@/lib/toast";

export type AttachmentItem = {
  id: string;
  taskId: string;
  fileName: string;
  contentType: string;
  size: number;
  /** ISO timestamp. */
  createdAt: string;
  uploaderId: string;
  uploaderName: string;
};

const attachmentsKey = (taskId: string | null) => ["attachments", taskId] as const;

export function attachmentUrl(taskId: string, attachmentId: string, inline = false): string {
  return `/api/tasks/${encodeURIComponent(taskId)}/attachments/${encodeURIComponent(attachmentId)}/download${
    inline ? "?disposition=inline" : ""
  }`;
}

export function useAttachments(taskId: string | null) {
  return useQuery({
    queryKey: attachmentsKey(taskId),
    enabled: Boolean(taskId),
    queryFn: async (): Promise<{ attachments: AttachmentItem[] }> => {
      const res = await api.api.tasks[":taskId"].attachments.$get({ param: { taskId: taskId! } });
      if (!res.ok) throw new Error("Failed to load attachments");
      const json = await res.json();
      return {
        attachments: json.attachments.map((a) => ({
          id: a.id,
          taskId: a.taskId,
          fileName: a.fileName,
          contentType: a.contentType,
          size: a.size,
          createdAt: a.createdAt,
          uploaderId: a.uploaderId,
          uploaderName: a.uploaderName,
        })),
      };
    },
  });
}

/** Uploads one file as multipart/form-data. Throws an Error carrying the server's message. */
export function useUploadAttachment(taskId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId!)}/attachments`, {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Upload failed (${res.status})`);
      }
      return res.json();
    },
    onError: (err, file) => showToast(`${file.name}: ${err instanceof Error ? err.message : "upload failed"}`),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: attachmentsKey(taskId) });
    },
  });
}

export function useDeleteAttachment(taskId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (attachmentId: string) => {
      const res = await api.api.tasks[":taskId"].attachments[":attachmentId"].$delete({
        param: { taskId: taskId!, attachmentId },
      });
      if (!res.ok) throw new Error("Failed to delete attachment");
      return res.json();
    },
    onError: () => showToast("Couldn't delete the file."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: attachmentsKey(taskId) });
    },
  });
}
