"use client";

import { useEffect, useRef, useState } from "react";
import { thesisWorkApi, type ThesisJob } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";

/**
 * Progress of one agent step. Asks the server every 3 s until the step is done or failed, then calls
 * `onDone` once. The page can be left: the step keeps running on the server.
 */
export function JobProgress({
  job,
  tx,
  titles,
  onDone,
}: {
  job: ThesisJob;
  tx: WorkText;
  titles?: Record<string, string>;
  onDone: (job: ThesisJob) => void;
}) {
  const [state, setState] = useState<ThesisJob>(job);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      thesisWorkApi
        .job(job.id)
        .then((j) => {
          if (!alive) return;
          setState(j);
          if (j.status === "done" || j.status === "failed") done.current(j);
          else timer = setTimeout(tick, 3000);
        })
        .catch(() => {
          if (alive) timer = setTimeout(tick, 6000);
        });
    };
    if (job.status === "done" || job.status === "failed") done.current(job);
    else timer = setTimeout(tick, 1500);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [job]);

  const step = state.step.startsWith("section:")
    ? tx.job.section(titles?.[state.step.slice(8)] ?? state.step.slice(8))
    : tx.job.steps[state.step] ?? "";
  const failed = state.status === "failed";
  return (
    <div role="status" aria-live="polite" className={`rounded-xl border px-4 py-3.5 ${failed ? "border-red-200 bg-red-50" : "border-line bg-soft"}`}>
      {failed ? (
        <p className="text-sm text-red-800">
          {tx.job.failed} {state.error}
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium text-primary">{tx.job.working}</span>
            <span className="tabular-nums text-muted">{state.progress}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(4, state.progress)}%` }} />
          </div>
          {step && <p className="mt-2 text-sm text-muted">{step}</p>}
          <p className="mt-1 text-xs text-muted">{tx.job.leave}</p>
        </>
      )}
    </div>
  );
}
