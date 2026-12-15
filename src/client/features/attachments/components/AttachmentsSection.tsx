import { showToast } from "@/lib/toast";
import { useAttachments, useDeleteAttachment, useUploadAttachment } from "../hooks/useAttachments";
import { AttachmentList } from "./AttachmentList";

type Props = {
  taskId: string;
  currentUserId: string | null;
  isWorkspaceAdmin: boolean;
};

export function AttachmentsSection({ taskId, currentUserId, isWorkspaceAdmin }: Props) {
  const { data, isLoading } = useAttachments(taskId);
  const upload = useUploadAttachment(taskId);
  const remove = useDeleteAttachment(taskId);

  return (
    <AttachmentList
      taskId={taskId}
      attachments={data?.attachments ?? []}
      currentUserId={currentUserId}
      isWorkspaceAdmin={isWorkspaceAdmin}
      loading={isLoading}
      uploading={upload.isPending}
      onUpload={async (files) => {
        // sequential: keeps the server's per-task limit check accurate and errors attributable
        for (const file of files) await upload.mutateAsync(file).catch(() => undefined);
      }}
      onDelete={(id) => remove.mutate(id)}
      onRejected={(name, message) => showToast(`${name}: ${message}`)}
    />
  );
}
