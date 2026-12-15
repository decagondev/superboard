import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useWorkspaces(enabled = true) {
  return useQuery({
    queryKey: ["workspaces"],
    enabled,
    queryFn: async () => {
      const res = await api.api.workspaces.$get();
      if (!res.ok) throw new Error("Failed to load workspaces");
      return res.json();
    },
  });
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const res = await api.api.workspaces.$post({ json: { name } });
      if (!res.ok) throw new Error("Failed to create workspace");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });
}

export function useWorkspaceMembers(workspaceId: string | null) {
  return useQuery({
    queryKey: ["workspace-members", workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const res = await api.api.workspaces[":workspaceId"].members.$get({
        param: { workspaceId: workspaceId! },
      });
      if (!res.ok) throw new Error("Failed to load workspace members");
      return res.json();
    },
  });
}

export function useCreateWorkspaceInvite(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { email: string; role: "admin" | "member" }) => {
      const res = await api.api.workspaces[":workspaceId"].invites.$post({
        param: { workspaceId: workspaceId! },
        json: input,
      });
      if (!res.ok) throw new Error("Failed to send invite");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspaceId],
      });
    },
  });
}

export function useUpdateMemberRole(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      memberUserId: string;
      role: "admin" | "member";
    }) => {
      const res = await api.api.workspaces[":workspaceId"].members[
        ":memberUserId"
      ].$patch({
        param: {
          workspaceId: workspaceId!,
          memberUserId: input.memberUserId,
        },
        json: { role: input.role },
      });
      if (!res.ok) throw new Error("Failed to update role");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspaceId],
      });
    },
  });
}

export function useRemoveWorkspaceMember(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (memberUserId: string) => {
      const res = await api.api.workspaces[":workspaceId"].members[
        ":memberUserId"
      ].$delete({
        param: { workspaceId: workspaceId!, memberUserId },
      });
      if (!res.ok) throw new Error("Failed to remove member");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["workspace-members", workspaceId],
      });
    },
  });
}

export function usePendingInvites(enabled = true) {
  return useQuery({
    queryKey: ["pending-invites"],
    enabled,
    queryFn: async () => {
      const res = await api.api.workspaces.invites.pending.$get();
      if (!res.ok) throw new Error("Failed to load pending invites");
      return res.json();
    },
  });
}

export function useAcceptInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) => {
      const res = await api.api.workspaces.invites[":token"].accept.$post({
        param: { token },
      });
      if (!res.ok) throw new Error("Failed to accept invite");
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      void queryClient.invalidateQueries({ queryKey: ["pending-invites"] });
    },
  });
}
