"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Paper } from "@/lib/papers-api";

/** A paper in "My saved papers" (backend: research/papers.py, SavedPapersView). */
export interface SavedPaper extends Paper {
  all_authors: string[];
  saved_at: string;
}

// Saves and removals still on their way, from any page: the list is read after them, never in between.
const writes = new Set<Promise<unknown>>();

function write<T>(path: string, init: RequestInit) {
  const request = api<T>(path, init);
  writes.add(request);
  request.catch(() => {}).finally(() => writes.delete(request));
  return request;
}

/** My saved papers. `toggle` shows the change at once and puts it back if the server refuses. */
export function useSavedPapers() {
  const [saved, setSaved] = useState<SavedPaper[] | null>(null); // null: not loaded yet
  const [error, setError] = useState<unknown>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const busy = useRef(new Set<string>());

  const load = useCallback(() => {
    Promise.allSettled([...writes]).then(() => api<{ results: SavedPaper[] }>("/research/papers/saved")).then(
      (res) => {
        setSaved(res.results);
        setLoadFailed(false);
      },
      () => setLoadFailed(true),
    );
  }, []);
  useEffect(load, [load]);

  async function toggle(paper: Paper) {
    if (!saved || busy.current.has(paper.id)) return;
    busy.current.add(paper.id);
    setError(null);
    const index = saved.findIndex((x) => x.id === paper.id);
    const without = (list: SavedPaper[] | null) => (list ?? []).filter((x) => x.id !== paper.id);
    try {
      if (index >= 0) {
        setSaved(without);
        await write(`/research/papers/saved/${paper.id}`, { method: "DELETE" });
      } else {
        setSaved((list) => [{ ...paper, all_authors: paper.authors, saved_at: new Date().toISOString() }, ...without(list)]);
        const row = await write<SavedPaper>("/research/papers/saved", { method: "POST", body: JSON.stringify({ id: paper.id }) });
        setSaved((list) => (list ?? []).map((x) => (x.id === row.id ? row : x)));
      }
    } catch (err) {
      setError(err);
      setSaved((list) => {
        const rest = without(list);
        return index >= 0 ? [...rest.slice(0, index), saved[index], ...rest.slice(index)] : rest;
      });
    } finally {
      busy.current.delete(paper.id);
    }
  }

  return { saved, savedIds: new Set((saved ?? []).map((x) => x.id)), toggle, error, loadFailed, reload: load };
}
