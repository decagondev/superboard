import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { localTodayKey } from "@/features/calendar/lib/calendar";
import type { InboxBucket } from "@shared/utils/inbox";

export type InboxItem = {
  id: string;
  boardId: string;
  listId: string;
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  dueDate: string | null;
  isCompleted: boolean;
  boardName: string;
  boardColor: string;
  workspaceId: string;
  workspaceName: string;
  listTitle: string;
};

export type InboxData = {
  today: string;
  total: number;
  groups: Record<InboxBucket, InboxItem[]>;
};

export const MY_TASKS_KEY = ["my-tasks"] as const;

/** Tasks assigned to me across every board, bucketed relative to the caller's local "today". */
export function useMyTasks(enabled = true) {
  const today = localTodayKey();
  return useQuery({
    queryKey: [...MY_TASKS_KEY, today],
    enabled,
    queryFn: async (): Promise<InboxData> => {
      const res = await api.api.tasks.me.$get({ query: { today } });
      if (!res.ok) throw new Error("Failed to load your tasks");
      return (await res.json()) as InboxData;
    },
  });
}
