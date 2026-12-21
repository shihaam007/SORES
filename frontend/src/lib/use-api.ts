"use client";

// Generic data-loading hook: one place for the loading / error / stale-response logic
// that pages used to repeat with useState + useEffect.

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useLocale } from "./locale";

export interface QueryState<T> {
  /** Last successful result. Kept while a newer request loads, so tables don't flash empty. */
  data: T | null;
  /** Message of the last failed request (backend text when available), or null. */
  error: string | null;
  /** True while a request is in flight (including the first one). */
  loading: boolean;
  /** Fetch again with the same key, e.g. after an action changed the data. */
  reload: () => void;
}

export interface QueryOptions {
  /** Wait this many ms after `key` changes before fetching (debounce typing). Default 0. */
  delay?: number;
  /** When false, nothing is fetched and `loading` stays false. Default true. */
  enabled?: boolean;
}

/**
 * Runs `fetcher` whenever `key` changes (or `reload()` is called).
 * `key` must describe everything the request depends on, e.g. JSON.stringify(query).
 * Responses that arrive after a newer request started are ignored.
 */
export function useApiQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  { delay = 0, enabled = true }: QueryOptions = {},
): QueryState<T> {
  const { t } = useLocale();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [tick, setTick] = useState(0);

  // Always calls the latest fetcher / text without making them effect dependencies.
  const run = useEffectEvent(() => fetcher());
  const fallback = useEffectEvent(() => t.common.error);

  useEffect(() => {
    if (!enabled) return;
    let stale = false;
    const id = setTimeout(() => {
      setLoading(true);
      run()
        .then((d) => {
          if (stale) return;
          setData(d);
          setError(null);
        })
        .catch((e: unknown) => {
          if (!stale) setError(e instanceof Error ? e.message : fallback());
        })
        .finally(() => {
          if (!stale) setLoading(false);
        });
    }, delay);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [key, tick, delay, enabled]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, loading: enabled && loading, reload };
}
