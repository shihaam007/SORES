"use client";

import { useState } from "react";
import { CloseIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/sample-results";

/** One row per paper. Custom columns are shown with a placeholder until AI extraction exists. */
export function ResultsTable({
  papers,
  customColumns,
  onRemoveColumn,
}: {
  papers: Paper[];
  customColumns: string[];
  onRemoveColumn: (name: string) => void;
}) {
  const { t } = useLocale();
  const [openQuotes, setOpenQuotes] = useState<Set<number>>(new Set());
  const c = t.results.columns;

  function toggleQuote(id: number) {
    setOpenQuotes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const th = "px-4 py-3 text-start text-xs font-semibold tracking-wide text-muted uppercase whitespace-nowrap";

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-soft print:overflow-visible print:shadow-none">
      <table className="w-full min-w-[900px] border-collapse text-sm print:min-w-0">
        <thead className="bg-soft">
          <tr>
            <th scope="col" className={`${th} w-[24%]`}>{c.title}</th>
            <th scope="col" className={th}>{c.authors}</th>
            <th scope="col" className={th}>{c.year}</th>
            <th scope="col" className={`${th} w-[24%]`}>{c.summary}</th>
            <th scope="col" className={`${th} w-[20%]`}>{c.findings}</th>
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
          {papers.map((p) => {
            const quoteOpen = openQuotes.has(p.id);
            return (
              <tr key={p.id} className="border-t border-line align-top transition-colors hover:bg-surface">
                <td className="px-4 py-4">
                  <div className="flex gap-2.5">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded bg-highlight text-[11px] font-semibold">
                      {p.id}
                    </span>
                    <span lang="en" dir="auto" className="font-display text-base leading-snug">
                      {p.title}
                    </span>
                  </div>
                </td>
                <td lang="en" dir="auto" className="px-4 py-4 text-muted">{p.authors}</td>
                <td className="px-4 py-4 tabular-nums text-muted">{p.year}</td>
                <td className="px-4 py-4">
                  <p lang="en" dir="auto" className="leading-relaxed">{p.summary}</p>
                  <button
                    type="button"
                    onClick={() => toggleQuote(p.id)}
                    aria-expanded={quoteOpen}
                    className="mt-2 text-xs font-medium text-primary-hover underline-offset-2 hover:underline print:hidden"
                  >
                    {quoteOpen ? t.results.hideQuote : t.results.showQuote}
                  </button>
                  {quoteOpen && (
                    <blockquote lang="en" dir="ltr" className="mt-2 rounded-md border-s-2 border-primary-hover bg-soft px-3 py-2 font-serif text-[15px] italic leading-relaxed">
                      “{p.quote}”
                    </blockquote>
                  )}
                </td>
                <td className="px-4 py-4">
                  <ul lang="en" dir="auto" className="list-disc space-y-1 ps-4 leading-relaxed marker:text-primary-hover">
                    {p.findings.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </td>
                <td className="px-4 py-4 text-end tabular-nums">{p.citations}</td>
                {customColumns.map((name) => (
                  <td key={name} className="px-4 py-4 text-xs text-muted italic">
                    {t.results.pendingExtraction}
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
