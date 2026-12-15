import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { UpdateSettings } from "@shared/validators/settings";
import type { CreateUserInput, UpdateUserInput } from "@shared/validators/admin";

/** An error from the admin API, carrying the server's machine-readable `code` (SELF, LAST_ADMIN, EMAIL_TAKEN...). */
export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number
  ) {
    super(message);
  }
}

async function failure(res: Response, fallback: string): Promise<never> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  throw new AdminApiError(body.error ?? fallback, body.code, res.status);
}

export type UserFilter = { q: string; role: "" | "user" | "admin"; status: "" | "active" | "disabled"; offset: number; limit: number };
export const DEFAULT_FILTER: UserFilter = { q: "", role: "", status: "", offset: 0, limit: 25 };

const ADMIN = ["admin"] as const;

export function useAdminOverview() {
  return useQuery({
    queryKey: [...ADMIN, "overview"],
    queryFn: async () => {
      const res = await api.api.admin.overview.$get();
      if (!res.ok) return failure(res, "Could not load the overview");
      return res.json();
    },
  });
}

export function useAdminUsers(filter: UserFilter) {
  return useQuery({
    queryKey: [...ADMIN, "users", filter],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const query: Record<string, string> = { limit: String(filter.limit), offset: String(filter.offset) };
      if (filter.q.trim()) query.q = filter.q.trim();
      if (filter.role) query.role = filter.role;
      if (filter.status) query.status = filter.status;
      const res = await api.api.admin.users.$get({ query });
      if (!res.ok) return failure(res, "Could not load users");
      return res.json();
    },
  });
}

export function useUserImpact(id: string | null) {
  return useQuery({
    queryKey: [...ADMIN, "impact", id],
    enabled: id !== null,
    gcTime: 0, // always fresh: this is the last thing an admin reads before deleting someone
    queryFn: async () => {
      const res = await api.api.admin.users[":id"].impact.$get({ param: { id: id! } });
      if (!res.ok) return failure(res, "Could not load what this would delete");
      return res.json();
    },
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: [...ADMIN, "settings"],
    queryFn: async () => {
      const res = await api.api.admin.settings.$get();
      if (!res.ok) return failure(res, "Could not load settings");
      return res.json();
    },
  });
}

export function useAdminAudit(offset: number, limit = 25) {
  return useQuery({
    queryKey: [...ADMIN, "audit", offset, limit],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await api.api.admin.audit.$get({ query: { limit: String(limit), offset: String(offset) } });
      if (!res.ok) return failure(res, "Could not load the audit log");
      return res.json();
    },
  });
}

function useAdminMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    // Anything an admin does can change the lists, the counts and the audit log.
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ADMIN }),
  });
}

export const useCreateUser = () =>
  useAdminMutation(async (json: CreateUserInput) => {
    const res = await api.api.admin.users.$post({ json });
    if (!res.ok) return failure(res, "Could not create the user");
    return res.json();
  });

export const useUpdateUser = () =>
  useAdminMutation(async ({ id, ...json }: { id: string } & UpdateUserInput) => {
    const res = await api.api.admin.users[":id"].$patch({ param: { id }, json });
    if (!res.ok) return failure(res, "Could not save the changes");
    return res.json();
  });

export const useSetDisabled = () =>
  useAdminMutation(async ({ id, disabled }: { id: string; disabled: boolean }) => {
    const route = api.api.admin.users[":id"][disabled ? "disable" : "enable"];
    const res = await route.$post({ param: { id } });
    if (!res.ok) return failure(res, disabled ? "Could not disable the user" : "Could not enable the user");
    return res.json();
  });

export const useResetPassword = () =>
  useAdminMutation(async ({ id, password }: { id: string; password: string }) => {
    const res = await api.api.admin.users[":id"].password.$post({ param: { id }, json: { password } });
    if (!res.ok) return failure(res, "Could not reset the password");
    return res.json();
  });

export const useDeleteUser = () =>
  useAdminMutation(async ({ id, confirmEmail }: { id: string; confirmEmail: string }) => {
    const res = await api.api.admin.users[":id"].$delete({ param: { id }, json: { confirmEmail } });
    if (!res.ok) return failure(res, "Could not delete the user");
    return res.json();
  });

export const useUpdateSettings = () =>
  useAdminMutation(async (json: UpdateSettings) => {
    const res = await api.api.admin.settings.$patch({ json });
    if (!res.ok) return failure(res, "Could not save the setting");
    return res.json();
  });
