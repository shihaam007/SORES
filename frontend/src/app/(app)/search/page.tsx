"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon, FileIcon, PlusIcon, SearchIcon, UploadIcon } from "@/components/icons";
import { ResultsTable } from "@/components/research/ResultsTable";
import { Button, ErrorNote } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { downloadCsv, printToPdf } from "@/lib/export";
import { useLocale } from "@/lib/locale";
import { searchPapers, type Paper, type PaperFilters, type SearchMode } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

export default function SearchPage() {
  const { user } = useAuth();
  const { t, locale } = useLocale();
  const pt = PAPERS_TEXT[locale];
  const [query, setQuery] = useState("");
  // Real papers (backend/research/papers.py -> OpenAlex).
  const [papers, setPapers] = useState<Paper[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<SearchMode>("semantic");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState<PaperFilters>({});
  const runId = useRef(0);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColumn, setNewColumn] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // "New search" in the sidebar clears everything, even when we're already here.
  useEffect(() => {
    function reset() {
      setQuery("");
      setSubmitted(null);
      setPapers([]);
      setCount(0);
      setPdfName(null);
      setColumns([]);
      setAddingColumn(false);
      inputRef.current?.focus();
    }
    window.addEventListener(NEW_SEARCH_EVENT, reset);
    return () => window.removeEventListener(NEW_SEARCH_EVENT, reset);
  }, []);

  /** First page of a new search (or more pages of the current one), newest request wins. */
  async function load(q: string, nextPage: number, f: PaperFilters, m: SearchMode) {
    const id = ++runId.current;
    setLoading(true);
    setFailed(false);
    try {
      const res = await searchPapers(q, nextPage, f, m);
      if (id !== runId.current) return;
      setPapers((prev) => (nextPage === 1 ? res.results : [...prev, ...res.results.filter((r) => !prev.some((x) => x.id === r.id))]));
      setCount(res.count);
      setPage(nextPage);
      setMode(res.mode);
    } catch {
      if (id === runId.current) setFailed(true);
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }

  function search(q: string, f: PaperFilters = filters) {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setQuery(trimmed);
    setSubmitted(trimmed);
    setPapers([]);
    setCount(0);
    load(trimmed, 1, f, "semantic");
  }

  function changeFilters(next: PaperFilters) {
    setFilters(next);
    if (submitted) search(submitted, next);
  }

  const hasMore = papers.length > 0 && papers.length < count && !loading;

  function addColumn(e: React.FormEvent) {
    e.preventDefault();
    const name = newColumn.trim();
    if (name && !columns.includes(name)) setColumns([...columns, name]);
    setNewColumn("");
    setAddingColumn(false);
  }

  function exportCsv() {
    const c = t.results.columns;
    downloadCsv(
      "sores-results.csv",
      [c.title, c.authors, c.year, pt.venue, pt.abstract, c.citations, "DOI", "URL", ...columns],
      papers.map((p) => [
        p.title,
        p.authors.join(", "),
        p.year ?? "",
        p.venue,
        p.abstract,
        p.citations,
        p.doi,
        p.url,
        ...columns.map(() => ""),
      ]),
    );
  }

  const firstName = user?.full_name.split(" ")[0] ?? "";
  const hasResults = submitted !== null;

  const searchForm = (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        search(query);
      }}
      className="print:hidden"
    >
      <div className="flex items-center gap-2 rounded-xl border border-line bg-white p-2 shadow-soft transition duration-150 focus-within:border-primary-hover focus-within:ring-4 focus-within:ring-highlight/60">
        <SearchIcon className="ms-2 size-5 shrink-0 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t.search.inputLabel}
          placeholder={t.search.placeholder}
          className={`min-w-0 flex-1 bg-transparent px-1 outline-none placeholder:text-muted/70 ${
            hasResults ? "py-2 text-base" : "py-3.5 text-lg"
          }`}
        />
        <Button type="submit" size={hasResults ? "md" : "lg"} disabled={!query.trim()}>
          {t.search.submit}
        </Button>
      </div>
    </form>
  );

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      {!hasResults ? (
        <div className="mx-auto max-w-3xl pt-6 sm:pt-12">
          <p className="text-sm text-muted">{t.search.welcome(firstName)}</p>
          <h1 className="mt-2 font-display text-[36px] leading-[1.1] sm:text-[54px]">{t.search.title}</h1>
          <div className="mt-8">{searchForm}</div>

          <div className="mt-6">
            <p className="text-xs font-semibold tracking-wider text-muted uppercase">{t.search.examplesLabel}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {t.search.examples.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => search(q)}
                  className="rounded-full border border-line bg-white px-3.5 py-1.5 text-start text-sm text-muted transition-colors duration-150 hover:border-primary-hover hover:text-primary"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-10 border-t border-line pt-6">
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => setPdfName(e.target.files?.[0]?.name ?? null)}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <UploadIcon className="size-4" />
              {t.search.upload}
            </Button>
            {pdfName && (
              <p role="status" className="mt-3 inline-flex items-start gap-2 rounded-lg bg-highlight/40 px-3.5 py-2.5 text-sm">
                <FileIcon className="mt-0.5 size-4 shrink-0" />
                {t.search.uploadNote(pdfName)}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {searchForm}

          <div className="flex flex-wrap items-end gap-3 print:hidden">
            <label className="text-xs font-medium text-muted">
              {pt.fromYear}
              <input type="number" min={1900} max={2100} inputMode="numeric" defaultValue={filters.fromYear ?? ""}
                onBlur={(e) => { const v = Number(e.target.value) || undefined; if (v !== filters.fromYear) changeFilters({ ...filters, fromYear: v }); }}
                className="mt-1 block w-28 rounded-lg border border-line bg-white px-3 py-2 text-sm text-primary outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight" />
            </label>
            <label className="text-xs font-medium text-muted">
              {pt.toYear}
              <input type="number" min={1900} max={2100} inputMode="numeric" defaultValue={filters.toYear ?? ""}
                onBlur={(e) => { const v = Number(e.target.value) || undefined; if (v !== filters.toYear) changeFilters({ ...filters, toYear: v }); }}
                className="mt-1 block w-28 rounded-lg border border-line bg-white px-3 py-2 text-sm text-primary outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight" />
            </label>
            <label className="mb-2 inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!filters.openAccess} onChange={(e) => changeFilters({ ...filters, openAccess: e.target.checked })}
                className="size-4 accent-[var(--color-primary-hover)]" />
              {pt.openAccessOnly}
            </label>
          </div>

          <p role="note" className="rounded-lg border border-highlight bg-highlight/30 px-4 py-3 text-sm print:hidden">
            {mode === "semantic" ? pt.source : pt.sourceKeyword}
          </p>

          <div>
            <p className="text-xs font-semibold tracking-wider text-muted uppercase">{t.results.question}</p>
            <h1 dir="auto" className="mt-2 font-display text-[28px] leading-[1.15] sm:text-[36px]">
              {submitted}
            </h1>
          </div>

          <section aria-labelledby="papers-title" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="papers-title" className="font-display text-2xl">
                {count > 0 ? pt.found(papers.length, count) : t.results.papers(papers.length)}
              </h2>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {addingColumn ? (
                  <form onSubmit={addColumn} className="flex items-center gap-2">
                    <input
                      autoFocus
                      value={newColumn}
                      onChange={(e) => setNewColumn(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && setAddingColumn(false)}
                      aria-label={t.results.columnName}
                      placeholder={t.results.columnPlaceholder}
                      className="w-44 rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
                    />
                    <Button type="submit" size="md" disabled={!newColumn.trim()}>
                      {t.results.add}
                    </Button>
                    <Button variant="ghost" onClick={() => setAddingColumn(false)}>
                      {t.results.cancel}
                    </Button>
                  </form>
                ) : (
                  <Button variant="secondary" onClick={() => setAddingColumn(true)}>
                    <PlusIcon className="size-4" />
                    {t.results.addColumn}
                  </Button>
                )}
                <Button variant="secondary" onClick={exportCsv}>
                  <DownloadIcon className="size-4" />
                  {t.results.exportCsv}
                </Button>
                <Button variant="secondary" onClick={printToPdf}>
                  <DownloadIcon className="size-4" />
                  {t.results.exportPdf}
                </Button>
              </div>
            </div>
            {failed && (
              <div className="space-y-3">
                <ErrorNote message={pt.error} />
                <Button variant="secondary" onClick={() => submitted && load(submitted, papers.length ? page + 1 : 1, filters, mode)}>{pt.retry}</Button>
              </div>
            )}
            {papers.length > 0 && (
              <ResultsTable
                papers={papers}
                customColumns={columns}
                onRemoveColumn={(name) => setColumns(columns.filter((c) => c !== name))}
              />
            )}
            {loading && <p role="status" className="py-8 text-center text-sm text-muted">{pt.loading}</p>}
            {!loading && !failed && papers.length === 0 && <p className="py-8 text-center text-sm text-muted">{pt.noResults}</p>}
            {hasMore && (
              <div className="flex justify-center print:hidden">
                <Button variant="secondary" onClick={() => submitted && load(submitted, page + 1, filters, mode)}>{pt.loadMore}</Button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
