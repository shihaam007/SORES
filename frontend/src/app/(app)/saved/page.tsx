"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { BookmarkIcon, DownloadIcon, SearchIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { PaperList } from "@/components/research/PaperList";
import { ResultsTable } from "@/components/research/ResultsTable";
import { usePaperView, ViewSwitch } from "@/components/research/ViewSwitch";
import { Button, buttonClass, ErrorNote } from "@/components/ui";
import { toBibtex, toRis } from "@/lib/citations";
import { downloadCsv, downloadText } from "@/lib/export";
import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";
import { useSavedPapers } from "@/lib/saved-papers";

type Sort = "saved" | "newest" | "cited";

export default function SavedPapersPage() {
  const { t, locale } = useLocale();
  const s = t.savedPage;
  const p = PAPERS_TEXT[locale];
  const { saved, savedIds, toggle, error, loadFailed, reload } = useSavedPapers();
  const [words, setWords] = useState("");
  const [sort, setSort] = useState<Sort>("saved");
  const [view, setView] = usePaperView();
  const [removed, setRemoved] = useState<Paper | null>(null);

  if (!saved) {
    return (
      <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-10 sm:px-8 sm:py-14">
        <PageHeader title={s.title} />
        {loadFailed ? (
          <>
            <ErrorNote message={p.savedLoadError} />
            <Button variant="secondary" onClick={reload}>{p.retry}</Button>
          </>
        ) : (
          <p role="status" className="text-muted">{p.savedLoading}</p>
        )}
      </div>
    );
  }

  function remove(paper: Paper) {
    setRemoved(paper);
    toggle(paper);
  }

  const notices = (
    <>
      {error !== null && <ErrorNote message={p.saveError} />}
      {removed && !savedIds.has(removed.id) && (
        <div role="status" className="flex items-center justify-between gap-4 rounded-lg bg-ink px-4 py-2.5 text-sm text-white print:hidden">
          <span className="min-w-0 truncate">{p.removed(removed.title)}</span>
          <button type="button" onClick={() => { toggle(removed); setRemoved(null); }}
            className="shrink-0 font-semibold text-accent-light underline-offset-2 hover:underline">
            {p.undo}
          </button>
        </div>
      )}
    </>
  );

  if (saved.length === 0) {
    return (
      <>
        <div className="mx-auto max-w-[1200px] px-4 pt-6 empty:hidden sm:px-8">{notices}</div>
        <EmptyState title={s.title} heading={s.emptyTitle} body={s.emptyBody} cta={s.cta} icon={<BookmarkIcon />} />
      </>
    );
  }

  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = saved.filter((x) => {
    const text = `${x.title} ${x.all_authors.join(" ")} ${x.venue} ${x.year ?? ""} ${x.abstract}`.toLowerCase();
    return wanted.every((w) => text.includes(w));
  });
  if (sort === "newest") shown.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  if (sort === "cited") shown.sort((a, b) => b.citations - a.citations);

  function exportCsv() {
    const c = t.results.columns;
    downloadCsv(
      "sores-saved-papers.csv",
      [c.title, c.authors, c.year, p.venue, p.abstract, c.citations, "DOI", "URL"],
      shown.map((x) => [x.title, x.all_authors.join("; "), x.year ?? "", x.venue, x.abstract, x.citations, x.doi, x.url]),
    );
  }

  const exports = [
    ["BibTeX", () => downloadText("sores-saved-papers.bib", toBibtex(shown), "application/x-bibtex")],
    ["RIS", () => downloadText("sores-saved-papers.ris", toRis(shown), "application/x-research-info-systems")],
    ["CSV", exportCsv],
  ] as const;
  const field = "rounded-lg border border-line bg-white py-2.5 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";
  const rows = { papers: shown, savedIds, onToggleSave: remove };

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-10 sm:px-8 sm:py-12">
      <PageHeader title={s.title} subtitle={p.savedIntro}
        actions={<Link href="/search" className={buttonClass("primary", "md", "print:hidden")}>{p.findMore}</Link>} />

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="relative min-w-56 flex-1">
          <SearchIcon className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted" />
          <input type="search" value={words} onChange={(e) => setWords(e.target.value)} aria-label={p.filterSaved} placeholder={p.filterSaved}
            className={`${field} w-full ps-9 pe-3`} />
        </div>
        <select aria-label={p.sort} value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${field} px-3`}>
          <option value="saved">{p.sortSaved}</option>
          <option value="newest">{p.sortNewest}</option>
          <option value="cited">{p.sortCited}</option>
        </select>
        <ViewSwitch view={view} onChange={setView} />
      </div>

      {notices}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">{p.savedCount(shown.length)}</p>
        <div role="group" aria-label={p.exportAs} className="flex flex-wrap items-center gap-2 print:hidden">
          {exports.map(([label, run]) => (
            <Button key={label} variant="outline" size="sm" disabled={!shown.length} onClick={run} aria-label={`${p.exportAs} ${label}`}>
              <DownloadIcon className="size-4" />
              {label}
            </Button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-muted">{p.noMatch}</p>
      ) : view === "table" ? (
        <ResultsTable {...rows} sort={sort} onSort={(by) => setSort(by ?? "saved")} />
      ) : (
        <PaperList {...rows} />
      )}
    </div>
  );
}
