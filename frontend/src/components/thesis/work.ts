import { ApiError } from "@/lib/api";
import type { WorkText } from "@/lib/thesis-text";

/** A user-facing message for a Thesis Agent API error (codes from contracts/api.md). */
export function workError(e: unknown, tx: WorkText): string {
  if (e instanceof ApiError) {
    const d = (e.data ?? {}) as { code?: string; needs?: string };
    if (d.code === "thesis_limit" || e.status === 429) return tx.errors.limit;
    if (d.code === "job_running") return tx.errors.running;
    if (d.code === "thesis_max_active") return tx.errors.maxActive;
    if (d.code === "stage_locked" && d.needs && tx.work.needs[d.needs]) return tx.work.needs[d.needs];
    if (d.code === "stale_version") return tx.editor.stale;
    if (d.code === "thesis_not_active") return tx.work.archivedNote;
    if (e.status < 500 && e.message) return e.message;
  }
  return tx.errors.generic;
}

export const STAGE_ORDER = [
  "intake", "ch1", "research", "ch2", "ch3", "proposal", "data", "ch4", "ch5", "book", "complete",
] as const;

export function stageIndex(stage: string) {
  return STAGE_ORDER.indexOf(stage as (typeof STAGE_ORDER)[number]);
}
