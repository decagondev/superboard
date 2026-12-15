import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { PublicConfig } from "@shared/validators/settings";

/**
 * The public app configuration (today: whether sign-up is open). Fetched fresh on every focus, so a
 * change made by the admin shows up on an already-open sign-in screen.
 */
export function useConfig() {
  return useQuery<PublicConfig>({
    queryKey: ["config"],
    queryFn: async () => {
      const res = await api.api.config.$get();
      if (!res.ok) throw new Error("Could not load the app configuration");
      return res.json();
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
