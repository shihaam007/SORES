"use client";

import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

/** Keep a paper in "My saved papers", or take it out again. The bookmark fills in when it is saved. */
export function SaveButton({ paper, saved, onToggle }: { paper: Paper; saved: boolean; onToggle: (paper: Paper) => void }) {
  const { locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? p.unsavePaper(paper.title) : p.savePaper(paper.title)}
      onClick={() => onToggle(paper)}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
        saved ? "border-accent bg-accent text-on-accent hover:bg-accent-hover" : "border-line bg-white hover:border-primary/40 hover:bg-soft"
      }`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M7 4.5h10v15l-5-3.5-5 3.5z" />
      </svg>
      {saved ? p.savedLabel : p.save}
    </button>
  );
}
