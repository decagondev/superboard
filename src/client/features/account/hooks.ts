import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth";

type Result<T> = { data?: T | null; error?: { message?: string; status?: number } | null };

/** Unwraps a Better Auth client result: the data, or an Error carrying the server's message. */
function unwrap<T>(res: Result<T>, fallback: string): T {
  if (res.error) throw new Error(res.error.message || fallback);
  return res.data as T;
}

const SESSIONS = ["account", "sessions"] as const;

export type SessionInfo = { id: string; token: string; userAgent?: string | null; ipAddress?: string | null; createdAt: string | Date; expiresAt: string | Date };

export function useSessions() {
  return useQuery({
    queryKey: SESSIONS,
    queryFn: async () => unwrap(await authClient.listSessions(), "Could not load your sessions") as unknown as SessionInfo[],
  });
}

export function useUpdateName() {
  return useMutation({
    mutationFn: async (name: string) => unwrap(await authClient.updateUser({ name }), "Could not save your name"),
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    // Always sign out every other device: someone who knew the old password should lose access.
    mutationFn: async (v: { currentPassword: string; newPassword: string }) =>
      unwrap(await authClient.changePassword({ ...v, revokeOtherSessions: true }), "Could not change your password"),
    onSuccess: () => void qc.invalidateQueries({ queryKey: SESSIONS }),
  });
}

export function useRevokeOtherSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await authClient.revokeOtherSessions(), "Could not sign out your other devices"),
    onSuccess: () => void qc.invalidateQueries({ queryKey: SESSIONS }),
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (token: string) => unwrap(await authClient.revokeSession({ token }), "Could not sign out that device"),
    onSuccess: () => void qc.invalidateQueries({ queryKey: SESSIONS }),
  });
}
