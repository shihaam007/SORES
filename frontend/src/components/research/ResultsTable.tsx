"use client";

import { useState } from "react";
import { ChevronDownIcon, CloseIcon } from "@/components/icons";
import { SaveButton } from "@/components/research/SaveButton";
import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

const LONG = 170; // about three lines in the abstract column

type TableSort = "newest" | "cited";

/** One row per real paper (OpenAlex). Custom columns are shown with a placeholder until extraction exists. */
export function ResultsTable({
  papers,
  savedIds,
  onToggleSave,
  onSimilar,
  sort,
  onSort,
  customColumns = [],
  onRemoveColumn,
}: {
  papers: Paper[];
  savedIds: Set<string>;
  onToggleSave: (paper: Paper) => void;
  onSimilar?: (paper: Paper) => void;
  /** The column the rows are ordered by, if any; null goes back to the default order. */
  sort: string;
  onSort: (sort: TableSort | null) => void;
  customColumns?: string[];
  onRemoveColumn?: (name: string) => void;
}) {
  const { t, locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  const [open, setOpen] = useState<Set<string>>(new Set());
  const c = t.results.columns;

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const th = "px-4 py-3 text-start text-sm font-semibold whitespace-nowrap";
  const link = "font-medium text-primary-hover underline-offset-2 hover:underline";

  const sortable = (by: TableSort, label: string, className = "") => (
    <th scope="col" aria-sort={sort === by ? "descending" : undefined} className={`${th} ${className}`}>
      <button type="button" onClick={() => onSort(sort === by ? null : by)}
        className={`inline-flex items-center gap-1 hover:text-primary-hover ${sort === by ? "text-primary-hover" : ""}`}>
        {label}
        <ChevronDownIcon className={`size-4 print:hidden ${sort === by ? "" : "opacity-40"}`} />
      </button>
    </th>
  );

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white print:overflow-visible">
      <table className="w-full min-w-[980px] border-collapse text-sm print:min-w-0">
        <thead className="bg-soft">
          <tr>
            <th scope="col" className={`${th} w-[34%] ps-5`}>{c.title}</th>
            {sortable("newest", c.year)}
            <th scope="col" className={`${th} w-[16%]`}>{p.venue}</th>
            <th scope="col" className={`${th} w-[32%]`}>{p.abstract}</th>
            {sortable("cited", c.citations)}
            {customColumns.map((name) => (
              <th key={name} scope="col" className={th}>
                <span className="inline-flex items-center gap-1.5">
                  {name}
                  <button type="button" onClick={() => onRemoveColumn?.(name)} aria-label={t.results.removeColumn(name)}
                    className="grid size-5 place-items-center rounded text-muted transition-colors hover:bg-white hover:text-primary print:hidden">
                    <CloseIcon className="size-3.5" />
                  </button>
                </span>
              </th>
            ))}
            <th scope="col" className={`${th} pe-5 print:hidden`}><span className="sr-only">{p.actions}</span></th>
          </tr>
        </thead>
        <tbody>
          {papers.map((paper) => {
            const full = open.has(paper.id);
            return (
              <tr key={paper.id} className="border-t border-line align-top transition-colors hover:bg-soft/40">
                <td className="py-4 ps-5 pe-4">
                  <a href={paper.url} target="_blank" rel="noopener noreferrer" lang="en" dir="auto"
                    className="block font-display text-[15px] leading-snug hover:text-primary-hover hover:underline">
                    {paper.title}
                  </a>
                  <p lang="en" dir="auto" className="mt-1 text-muted">{paper.authors.join(", ")}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 print:hidden">
                    {paper.open_access && <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">{p.openAccess}</span>}
                    {paper.pdf_url && <a href={paper.pdf_url} target="_blank" rel="noopener noreferrer" className={link}>{p.pdf}</a>}
                    {onSimilar && <button type="button" onClick={() => onSimilar(paper)} className={link}>{p.similar}</button>}
                  </div>
                </td>
                <td className="px-4 py-4 tabular-nums">{paper.year ?? ""}</td>
                <td lang="en" dir="auto" className="px-4 py-4 text-muted">{paper.venue}</td>
                <td className="px-4 py-4">
                  {paper.abstract ? (
                    <>
                      <p lang="en" dir="auto" className={`leading-relaxed ${full ? "" : "line-clamp-3"}`}>{paper.abstract}</p>
                      {paper.abstract.length > LONG && (
                        <button type="button" onClick={() => toggle(paper.id)} aria-expanded={full} className={`mt-1 print:hidden ${link}`}>
                          {full ? p.hideAbstract : p.showAbstract}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-muted">{p.noAbstract}</p>
                  )}
                </td>
                <td className="px-4 py-4 tabular-nums">{paper.citations.toLocaleString("en")}</td>
                {customColumns.map((name) => (
                  <td key={name} className="px-4 py-4 text-muted">{p.notExtracted}</td>
                ))}
                <td className="py-3.5 ps-2 pe-5 text-end print:hidden">
                  <SaveButton paper={paper} saved={savedIds.has(paper.id)} onToggle={onToggleSave} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
