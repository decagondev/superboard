import { useSyncExternalStore } from "react";

const URL_EVENT = "superboard:urlchange";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(URL_EVENT, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(URL_EVENT, listener);
  };
}

export function getSearchParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

/** Sets (or clears when null) a query param without reloading; notifies subscribers. */
export function setSearchParam(
  key: string,
  value: string | null,
  options: { replace?: boolean } = {}
) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  const method = options.replace ? "replaceState" : "pushState";
  window.history[method](null, "", url);
  window.dispatchEvent(new Event(URL_EVENT));
}

/** URL-synced state: `?key=value`. Back/forward buttons work because it follows popstate. */
export function useSearchParam(key: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => getSearchParam(key),
    () => null
  );
  return [
    value,
    (next: string | null, options?: { replace?: boolean }) =>
      setSearchParam(key, next, options),
  ] as const;
}

/** Current `location.search` as a string snapshot (re-renders on any URL change). */
export function useSearchString(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => ""
  );
}

/** Updates several params in a single history entry (null clears a param). */
export function setSearchParams(
  updates: Record<string, string | null>,
  options: { replace?: boolean } = {}
) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  const method = options.replace ? "replaceState" : "pushState";
  window.history[method](null, "", url);
  window.dispatchEvent(new Event(URL_EVENT));
}
