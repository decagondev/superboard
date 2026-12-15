import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { showToast } from "@/lib/toast";

/**
 * Generic optimistic mutation options (RISK-04): snapshot the cache in onMutate, restore it
 * (and surface a toast) in onError, always invalidate in onSettled.
 */
export function optimisticMutationOptions<TData, TVars, TResult>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  mutationFn: (vars: TVars) => Promise<TResult>,
  apply: (data: TData, vars: TVars) => TData,
  emptyData: TData,
  errorMessage: string,
  /** Other caches derived from the same data (e.g. the My Tasks inbox). */
  alsoInvalidate: readonly QueryKey[] = []
) {
  return {
    mutationFn,
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TData>(queryKey);
      queryClient.setQueryData<TData>(queryKey, (old) => apply(old ?? emptyData, vars));
      return { previous };
    },
    onError: (
      _err: unknown,
      _vars: TVars,
      ctx: { previous: TData | undefined } | undefined
    ) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKey, ctx.previous);
      }
      showToast(errorMessage);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      for (const key of alsoInvalidate) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  };
}
