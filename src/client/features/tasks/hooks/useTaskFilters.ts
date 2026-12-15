import { useMemo } from "react";
import { setSearchParams, useSearchString } from "@/lib/url-state";
import {
  EMPTY_FILTERS,
  filtersToParams,
  parseFilters,
  type TaskFilters,
} from "../lib/filter";

/** Board filters live in the URL (`?q=&assignee=&labels=&priority=`) so views are shareable. */
export function useTaskFilters() {
  const search = useSearchString();
  const filters = useMemo(() => parseFilters(search), [search]);

  function update(patch: Partial<TaskFilters>, options: { replace?: boolean } = {}) {
    setSearchParams(filtersToParams({ ...filters, ...patch }), options);
  }

  function clear() {
    setSearchParams(filtersToParams(EMPTY_FILTERS));
  }

  return { filters, update, clear };
}
