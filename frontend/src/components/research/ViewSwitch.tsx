"use client";

import { useState, useSyncExternalStore } from "react";
import { useLocale } from "@/lib/locale";
import { PAPERS_TEXT } from "@/lib/papers-text";

export type PaperView = "list" | "table";

const WIDE = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** The table on wide screens and the list on phones, until the person chooses one. */
export function usePaperView() {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => true);
  const [chosen, setChosen] = useState<PaperView | null>(null);
  return [chosen ?? (wide ? "table" : "list"), setChosen] as const;
}

export function ViewSwitch({ view, onChange }: { view: PaperView; onChange: (view: PaperView) => void }) {
  const { locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  return (
    <div role="group" aria-label={p.view} className="flex rounded-lg border border-line bg-white p-1">
      {(["table", "list"] as const).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => onChange(v)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === v ? "bg-highlight text-primary" : "text-muted hover:text-primary"}`}>
          {p[v]}
        </button>
      ))}
    </div>
  );
}
