// Offline answering for public forms: a draft per form, a queue of responses submitted without a
// connection, and syncing that queue when the browser is back online.
//
// Stored in localStorage (small, works everywhere); when storage is blocked (private mode, full
// disk) everything falls back to memory for the open page. Files are never queued: a response
// with new files needs a connection. Each queued response carries its own id (client_id), so a
// retry after a dropped connection is recognised by the server and not saved twice.

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError } from "./api";
import { submitResponse, type AnswerValue, type Screening, type SubmitResult } from "./forms-api";
import { newId } from "./forms-logic";

const DRAFT_KEY = (slug: string) => `sores.forms.draft.${slug}`;
const QUEUE_KEY = (slug: string) => `sores.forms.queue.${slug}`;
const CHANGED = "sores-forms-offline";

export interface Draft {
  answers: Record<string, AnswerValue>;
  email: string;
  history: string[];
  saved_at: string;
}

export interface QueuedResponse {
  client_id: string;
  answers: Record<string, unknown>;
  email: string;
  captured_at: string;
  /** The consent gate's answers, sent with the response. */
  screening?: Screening;
  /** Last failure the server gave (e.g. the form closed); the item stays until sent or removed. */
  error?: string;
}

const memory = new Map<string, string>();

function read<T>(key: string): T | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    raw = memory.get(key) ?? null;
  }
  if (raw === null) raw = memory.get(key) ?? null;
  try {
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  const raw = value === null ? null : JSON.stringify(value);
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    if (raw === null) memory.delete(key);
    else memory.set(key, raw); // storage blocked or full: keep it for this page at least
  }
  window.dispatchEvent(new Event(CHANGED));
}

// ------------------------------------------------------------------ drafts

export const loadDraft = (slug: string) => read<Draft>(DRAFT_KEY(slug));
export const saveDraft = (slug: string, d: Omit<Draft, "saved_at">) => write(DRAFT_KEY(slug), { ...d, saved_at: new Date().toISOString() });
export const clearDraft = (slug: string) => write(DRAFT_KEY(slug), null);

// ------------------------------------------------------------------ consent gate

// The consent gate's answers are kept on this device until the response is sent, so a reload or an offline
// draft does not ask again; after sending, the next respondent on the device is asked afresh.
const SCREENING_KEY = (slug: string) => `sores.forms.screening.${slug}`;

export function loadScreening(slug: string): Screening | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(SCREENING_KEY(slug)) ?? "null") as Screening | null;
    return s && s.consent === "yes" && (s.background === "yes" || s.background === "no") ? s : null;
  } catch {
    return null;
  }
}
export function saveScreening(slug: string, s: Screening) {
  try {
    window.localStorage.setItem(SCREENING_KEY(slug), JSON.stringify(s));
  } catch {
    /* storage blocked: the gate is simply asked again after a reload */
  }
}
export function clearScreening(slug: string) {
  try {
    window.localStorage.removeItem(SCREENING_KEY(slug));
  } catch {
    /* nothing kept */
  }
}

// ------------------------------------------------------------------ queue

export const queued = (slug: string) => read<QueuedResponse[]>(QUEUE_KEY(slug)) ?? [];

export function enqueue(slug: string, answers: Record<string, unknown>, email: string, screening?: Screening) {
  const item: QueuedResponse = { client_id: newId(), answers, email, captured_at: new Date().toISOString(), ...(screening ? { screening } : {}) };
  write(QUEUE_KEY(slug), [...queued(slug), item]);
  return item;
}

export function dropQueued(slug: string, clientId: string) {
  const rest = queued(slug).filter((q) => q.client_id !== clientId);
  write(QUEUE_KEY(slug), rest.length ? rest : null);
}

function setError(slug: string, clientId: string, error: string | undefined) {
  write(
    QUEUE_KEY(slug),
    queued(slug).map((q) => (q.client_id === clientId ? { ...q, error } : q)),
  );
}

/** True when the request never reached the server (offline, DNS, timeout) — worth retrying as is. */
export function isNetworkError(err: unknown) {
  return !(err instanceof ApiError) || err.status === 0 || err.status >= 500 || err.status === 429;
}

const syncing = new Set<string>();

/**
 * Send every queued response, one at a time, oldest first. A response the server refuses
 * (closed form, invalid answer) keeps its error and stays queued; a network failure stops the
 * run (the rest are tried next time). Nothing is removed unless the server confirmed it.
 */
export async function syncQueue(slug: string): Promise<{ sent: number; failed: number; results: SubmitResult[] }> {
  const out = { sent: 0, failed: 0, results: [] as SubmitResult[] };
  if (syncing.has(slug)) return out;
  syncing.add(slug);
  try {
    for (const item of queued(slug)) {
      try {
        const res = await submitResponse(slug, item.answers, item.email, {}, { client_id: item.client_id, captured_at: item.captured_at, ...item.screening });
        dropQueued(slug, item.client_id);
        out.sent++;
        out.results.push(res);
      } catch (err) {
        out.failed++;
        if (isNetworkError(err)) break;
        setError(slug, item.client_id, err instanceof Error ? err.message : String(err));
      }
    }
  } finally {
    syncing.delete(slug);
  }
  return out;
}

// ------------------------------------------------------------------ hooks

function subscribe(cb: () => void) {
  window.addEventListener(CHANGED, cb);
  window.addEventListener("storage", cb); // other tabs
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener(CHANGED, cb);
    window.removeEventListener("storage", cb);
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** navigator.onLine, kept up to date (true on the server render). */
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** The queue for one form, kept up to date across tabs. */
export function useQueue(slug: string | null | undefined) {
  const [list, setList] = useState<QueuedResponse[]>([]);
  useEffect(() => {
    if (!slug) return;
    const update = () => setList(queued(slug));
    update();
    return subscribe(update);
  }, [slug]);
  return list;
}

/** Sends the queue whenever the browser comes back online (and once when the page opens). */
export function useAutoSync(slug: string | null | undefined, onSent?: (n: number) => void) {
  const online = useOnline();
  useEffect(() => {
    if (!slug || !online || !queued(slug).length) return;
    let alive = true;
    syncQueue(slug).then((r) => {
      if (alive && r.sent) onSent?.(r.sent);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run on reconnect only, not when the callback changes
  }, [slug, online]);
}
