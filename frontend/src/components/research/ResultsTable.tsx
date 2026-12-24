"use client";

import { useState } from "react";
import { CloseIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

const SHORT = 280;

/** One row per real paper (OpenAlex). Custom columns are shown with a placeholder until extraction exists. */
export function ResultsTable({
  papers,
  customColumns,
  onRemoveColumn,
}: {
  papers: Paper[];
  customColumns: string[];
  onRemoveColumn: (name: string) => void;
}) {
  const { t, locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  const [open, setOpen] = useState<Set<string>>(new Set());
  const c = t.results.columns;

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const th = "px-4 py-3 text-start text-xs font-semibold tracking-wide text-muted uppercase whitespace-nowrap";
  const link = "font-medium text-primary-hover underline-offset-2 hover:underline";

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-soft print:overflow-visible print:shadow-none">
      <table className="w-full min-w-[900px] border-collapse text-sm print:min-w-0">
        <thead className="bg-soft">
          <tr>
            <th scope="col" className={`${th} w-[28%]`}>{c.title}</th>
            <th scope="col" className={th}>{c.authors}</th>
            <th scope="col" className={th}>{c.year}</th>
            <th scope="col" className={th}>{p.venue}</th>
            <th scope="col" className={`${th} w-[34%]`}>{p.abstract}</th>
            <th scope="col" className={`${th} text-end`}>{c.citations}</th>
            {customColumns.map((name) => (
              <th key={name} scope="col" className={th}>
                <span className="inline-flex items-center gap-1.5 normal-case">
                  {name}
                  <button
                    type="button"
                    onClick={() => onRemoveColumn(name)}
                    aria-label={t.results.removeColumn(name)}
                    className="grid size-5 place-items-center rounded text-muted transition-colors hover:bg-white hover:text-primary print:hidden"
                  >
                    <CloseIcon className="size-3.5" />
                  </button>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {papers.map((paper, i) => {
            const full = open.has(paper.id);
            const long = paper.abstract.length > SHORT;
            const shown = full || !long ? paper.abstract : `${paper.abstract.slice(0, SHORT).trimEnd()}…`;
            return (
              <tr key={paper.id} className="border-t border-line align-top transition-colors hover:bg-surface">
                <td className="px-4 py-4">
                  <div className="flex gap-2.5">
                    <span className="mt-0.5 grid h-5 min-w-5 shrink-0 place-items-center rounded bg-highlight px-1 text-[11px] font-semibold">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <a href={paper.url} target="_blank" rel="noopener noreferrer" lang="en" dir="auto"
                        className="font-display text-base leading-snug hover:text-primary-hover hover:underline">
                        {paper.title}
                      </a>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs print:hidden">
                        {paper.open_access && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">{p.openAccess}</span>
                        )}
                        {paper.pdf_url && (
                          <a href={paper.pdf_url} target="_blank" rel="noopener noreferrer" className={link}>{p.pdf}</a>
                        )}
                        <a href={paper.url} target="_blank" rel="noopener noreferrer" className={link}>{p.open}</a>
                      </div>
                    </div>
                  </div>
                </td>
                <td lang="en" dir="auto" className="px-4 py-4 text-muted">{paper.authors.join(", ")}</td>
                <td className="px-4 py-4 tabular-nums text-muted">{paper.year ?? ""}</td>
                <td lang="en" dir="auto" className="px-4 py-4 text-muted">{paper.venue}</td>
                <td className="px-4 py-4">
                  {paper.abstract ? (
                    <>
                      <p lang="en" dir="auto" className="leading-relaxed">{shown}</p>
                      {long && (
                        <button
                          type="button"
                          onClick={() => toggle(paper.id)}
                          aria-expanded={full}
                          className="mt-2 text-xs font-medium text-primary-hover underline-offset-2 hover:underline print:hidden"
                        >
                          {full ? p.hideAbstract : p.showAbstract}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-muted italic">{p.noAbstract}</p>
                  )}
                </td>
                <td className="px-4 py-4 text-end tabular-nums">{paper.citations.toLocaleString("en")}</td>
                {customColumns.map((name) => (
                  <td key={name} className="px-4 py-4 text-xs text-muted italic">
                    {p.notExtracted}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
