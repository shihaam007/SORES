"use client";

import { useState } from "react";
import { SaveButton } from "@/components/research/SaveButton";
import { Button, buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

const SHORT = 320;

interface Actions {
  savedIds: Set<string>;
  onToggleSave: (paper: Paper) => void;
  onSimilar?: (paper: Paper) => void;
}

/** The results as a reading list: title, who and where, the abstract, then what you can do with it. */
export function PaperList({ papers, ...actions }: { papers: Paper[] } & Actions) {
  return (
    <ol className="divide-y divide-line rounded-xl border border-line bg-white">
      {papers.map((paper) => (
        <PaperItem key={paper.id} paper={paper} {...actions} />
      ))}
    </ol>
  );
}

function PaperItem({ paper, savedIds, onToggleSave, onSimilar }: { paper: Paper } & Actions) {
  const { locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  const [open, setOpen] = useState(false);
  const long = paper.abstract.length > SHORT;
  const abstract = open || !long ? paper.abstract : `${paper.abstract.slice(0, SHORT).trimEnd()}…`;

  return (
    <li className="px-5 py-6 sm:px-7 print:break-inside-avoid">
      <h3 lang="en" dir="auto" className="max-w-[70ch] font-display text-lg leading-snug">
        <a href={paper.url} target="_blank" rel="noopener noreferrer" className="hover:text-primary-hover hover:underline">{paper.title}</a>
      </h3>
      <p lang="en" dir="auto" className="mt-1.5 text-sm text-muted">
        {paper.authors.join(", ")}
        {paper.year ? ` (${paper.year})` : ""}
        {paper.venue && <>. <cite>{paper.venue}</cite></>}
      </p>
      {paper.abstract ? (
        <p lang="en" dir="auto" className="mt-3 max-w-[75ch] text-[15px] leading-relaxed">
          {abstract}{" "}
          {long && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
              className="font-medium text-primary-hover underline-offset-2 hover:underline print:hidden">
              {open ? p.hideAbstract : p.showAbstract}
            </button>
          )}
        </p>
      ) : (
        <p className="mt-3 text-sm text-muted">{p.noAbstract}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="tabular-nums text-muted">{p.cited(paper.citations)}</span>
        {paper.open_access && <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">{p.openAccess}</span>}
        <span className="flex flex-wrap gap-2 sm:ms-auto print:hidden">
          {onSimilar && <Button variant="ghost" size="sm" onClick={() => onSimilar(paper)}>{p.similar}</Button>}
          <SaveButton paper={paper} saved={savedIds.has(paper.id)} onToggle={onToggleSave} />
          {paper.pdf_url && (
            <a href={paper.pdf_url} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm")}>{p.pdf}</a>
          )}
          <a href={paper.url} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm")}>{p.open}</a>
        </span>
      </div>
    </li>
  );
}
