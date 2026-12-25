"use client";

import { useEffect, useRef, useState } from "react";
import { ChartIcon, DownloadIcon, PlusIcon } from "@/components/icons";
import { PaperList } from "@/components/research/PaperList";
import { ResultsTable } from "@/components/research/ResultsTable";
import { SearchComposer } from "@/components/research/SearchComposer";
import { usePaperView, ViewSwitch } from "@/components/research/ViewSwitch";
import { YearStrip, type YearRange } from "@/components/research/YearStrip";
import { Button, ErrorNote } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { downloadCsv, printToPdf } from "@/lib/export";
import { useLocale } from "@/lib/locale";
import { FILE_MAX_MB, readPaperFile, searchPapers, type Paper, type PaperFilters, type SearchMode } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";
import { useSavedPapers } from "@/lib/saved-papers";

/** What the papers are related to when the search did not start from a typed question. */
type Subject = { kind: "file" | "paper"; name: string; title: string; query: string; paperId: string | null };
type Sort = "match" | "newest" | "cited";

const isLimit = (err: unknown) => err instanceof ApiError && err.status === 429;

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
  const [failed, setFailed] = useState<string | null>(null);
  const [filters, setFilters] = useState<PaperFilters>({});
  const runId = useRef(0);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [reading, setReading] = useState<string | null>(null); // name of the file being read
  const [fileError, setFileError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("match");
  const [view, setView] = usePaperView();
  const [showYears, setShowYears] = useState(false);
  const { savedIds, toggle: toggleSave, error: saveError } = useSavedPapers();
  const [years, setYears] = useState<YearRange | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColumn, setNewColumn] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // "New search" in the sidebar clears everything, even when we're already here.
  useEffect(() => {
    function reset() {
      runId.current++; // drop answers still on their way
      setLoading(false);
      setFailed(null);
      setQuery("");
      setSubmitted(null);
      setPapers([]);
      setCount(0);
      setSubject(null);
      setReading(null);
      setFileError(null);
      setYears(null);
      setFilters({});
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
    setFailed(null);
    try {
      const res = await searchPapers(q, nextPage, f, m);
      if (id !== runId.current) return;
      setPapers((prev) => (nextPage === 1 ? res.results : [...prev, ...res.results.filter((r) => !prev.some((x) => x.id === r.id))]));
      setCount(res.count);
      setPage(nextPage);
      setMode(res.mode);
    } catch (err) {
      if (id === runId.current) setFailed(isLimit(err) ? pt.limit : pt.error);
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }

  /** `text` is what is searched; `subject` is set when it came from a file or a paper. */
  function run(text: string, f: PaperFilters, from: Subject | null) {
    setSubject(from);
    setSubmitted(text);
    setPapers([]);
    setCount(0);
    setYears(null);
    setFileError(null);
    setReading(null);
    load(text, 1, f, "semantic");
  }

  function search(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setQuery(trimmed);
    run(trimmed, filters, null);
  }

  async function searchFile(file: File) {
    setFileError(null);
    if (file.size > FILE_MAX_MB * 1024 * 1024) return setFileError(pt.tooBig);
    const id = ++runId.current;
    setLoading(false);
    setReading(file.name);
    try {
      const read = await readPaperFile(file);
      if (id !== runId.current) return;
      setQuery("");
      run(read.query, filters, { kind: "file", name: read.name, title: read.title, query: read.query, paperId: read.paper?.id ?? null });
    } catch (err) {
      if (id !== runId.current) return;
      setReading(null);
      setFileError(isLimit(err) ? pt.limit : err instanceof ApiError ? err.message : pt.error);
    }
  }

  function searchSimilar(paper: Paper) {
    const text = `${paper.title}\n${paper.abstract}`.slice(0, 1400);
    setQuery("");
    run(text, filters, { kind: "paper", name: paper.title, title: paper.title, query: text, paperId: paper.id });
    window.scrollTo({ top: 0 });
  }

  function changeFilters(next: PaperFilters) {
    setFilters(next);
    if (submitted) run(submitted, next, subject);
  }

  // The paper we started from is not a result about itself.
  const related = papers.filter((x) => x.id !== subject?.paperId);
  const shown = related.filter((x) => !years || (x.year !== null && x.year >= years[0] && x.year <= years[1]));
  if (sort === "newest") shown.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  if (sort === "cited") shown.sort((a, b) => b.citations - a.citations);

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
      shown.map((p) => [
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

  const field = "rounded-lg border border-line bg-white px-3 py-2 text-sm text-primary outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";

  const composer = (
    <div className="space-y-3">
      <SearchComposer
        value={query}
        onChange={setQuery}
        onSearch={() => search(query)}
        onFile={searchFile}
        onRemoveFile={() => window.dispatchEvent(new Event(NEW_SEARCH_EVENT))}
        fileName={reading ?? (subject?.kind === "file" ? subject.name : null)}
        reading={reading !== null}
        compact={hasResults}
        inputRef={inputRef}
      />
      <ErrorNote message={fileError} />
    </div>
  );

  if (!hasResults) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8 sm:py-20">
        <p className="text-muted">{t.search.welcome(firstName)}</p>
        <h1 className="mt-2 font-display text-[34px] leading-[1.1] text-balance sm:text-[52px]">{t.search.title}</h1>
        <div className="mt-8">{composer}</div>
        <p className="mt-3 px-1 text-sm text-muted">{pt.filePrivacy}</p>

        <h2 className="mt-12 text-sm font-semibold">{t.search.examplesLabel}</h2>
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {t.search.examples.map((q) => (
            <li key={q}>
              <button type="button" onClick={() => search(q)} dir="auto"
                className="w-full px-1 py-3.5 text-start transition-colors hover:bg-soft hover:text-primary-hover">
                {q}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-8 sm:py-8">
      {composer}

      {/* A typed question is already in the box above; a file or paper needs its title here. */}
      <header className={subject ? "" : "sr-only print:not-sr-only"}>
        {subject && <p className="text-sm text-muted">{pt.relatedTo}</p>}
        <h1 dir="auto" className="mt-0.5 max-w-[60ch] font-display text-xl leading-snug text-balance sm:text-2xl">
          {subject ? subject.title : submitted}
        </h1>
        {subject?.kind === "file" && (
          <details className="mt-2 max-w-[75ch] text-sm print:hidden">
            <summary className="cursor-pointer font-medium text-primary-hover">{pt.whatWeRead}</summary>
            <p dir="auto" className="mt-2 border-s-2 border-line ps-4 leading-relaxed whitespace-pre-line text-muted">{subject.query}</p>
            <p className="mt-2 text-muted">{pt.filePrivacy}</p>
          </details>
        )}
      </header>

      <section aria-labelledby="papers-title" className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-sm print:hidden">
          <select aria-label={pt.sort} value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={field}>
            <option value="match">{pt.sortMatch}</option>
            <option value="newest">{pt.sortNewest}</option>
            <option value="cited">{pt.sortCited}</option>
          </select>
          {(["fromYear", "toYear"] as const).map((name) => (
            <label key={name} className="inline-flex items-center gap-2 text-muted">
              {pt[name]}
              <input type="number" min={1900} max={2100} inputMode="numeric" defaultValue={filters[name] ?? ""}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  const year = n >= 1900 && n <= 2100 ? n : undefined;
                  if (!year) e.target.value = "";
                  if (year !== filters[name]) changeFilters({ ...filters, [name]: year });
                }}
                className={`${field} w-20`} />
            </label>
          ))}
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={!!filters.openAccess} onChange={(e) => changeFilters({ ...filters, openAccess: e.target.checked })}
              className="size-4 accent-[var(--color-primary-hover)]" />
            {pt.openAccessOnly}
          </label>
          <div className="ms-auto">
            <ViewSwitch view={view} onChange={setView} />
          </div>
        </div>

        {papers.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="papers-title" className="font-display text-xl">{pt.found(shown.length, count)}</h2>
              <p className="mt-0.5 text-sm text-muted">{mode === "semantic" ? pt.source : pt.sourceKeyword}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button variant={showYears || years ? "secondary" : "outline"} size="sm" aria-expanded={showYears}
                onClick={() => { setShowYears(!showYears); setYears(null); }}>
                <ChartIcon className="size-4" />
                {pt.showYears}
              </Button>
              {addingColumn ? (
                <form onSubmit={addColumn} className="flex items-center gap-2">
                  <input autoFocus value={newColumn} onChange={(e) => setNewColumn(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setAddingColumn(false)}
                    aria-label={t.results.columnName} placeholder={t.results.columnPlaceholder} className={`${field} w-40 py-1.5!`} />
                  <Button type="submit" size="sm" disabled={!newColumn.trim()}>{t.results.add}</Button>
                  <Button variant="ghost" size="sm" onClick={() => setAddingColumn(false)}>{t.results.cancel}</Button>
                </form>
              ) : view === "table" && (
                <Button variant="outline" size="sm" onClick={() => setAddingColumn(true)}>
                  <PlusIcon className="size-4" />
                  {t.results.addColumn}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={exportCsv}>
                <DownloadIcon className="size-4" />
                {t.results.exportCsv}
              </Button>
              <Button variant="outline" size="sm" onClick={printToPdf}>
                <DownloadIcon className="size-4" />
                {t.results.exportPdf}
              </Button>
            </div>
          </div>
        )}

        {showYears && related.length > 0 && <YearStrip papers={related} selected={years} onSelect={setYears} />}
        {saveError !== null && <ErrorNote message={pt.saveError} />}

        {shown.length > 0 && (view === "table" ? (
          <ResultsTable papers={shown} savedIds={savedIds} onToggleSave={toggleSave} onSimilar={searchSimilar}
            sort={sort} onSort={(by) => setSort(by ?? "match")}
            customColumns={columns} onRemoveColumn={(name) => setColumns(columns.filter((c) => c !== name))} />
        ) : (
          <PaperList papers={shown} savedIds={savedIds} onToggleSave={toggleSave} onSimilar={searchSimilar} />
        ))}
        {failed && (
          <div className="space-y-3">
            <ErrorNote message={failed} />
            <Button variant="secondary" onClick={() => load(submitted, papers.length ? page + 1 : 1, filters, mode)}>{pt.retry}</Button>
          </div>
        )}
        {loading && (
          <div role="status">
            <p className="pb-3 text-sm text-muted">{pt.loading}</p>
            {papers.length === 0 && (
              <div aria-hidden className="divide-y divide-line rounded-xl border border-line bg-white motion-safe:animate-pulse">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="space-y-3 px-7 py-6">
                    <div className="h-5 w-2/3 rounded bg-soft" />
                    <div className="h-3.5 w-1/3 rounded bg-soft" />
                    <div className="h-14 rounded bg-soft" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {!loading && !failed && related.length === 0 && <p className="py-8 text-center text-muted">{pt.noResults}</p>}
        {hasMore && !failed && (
          <div className="flex justify-center print:hidden">
            <Button variant="secondary" onClick={() => load(submitted, page + 1, filters, mode)}>{pt.loadMore}</Button>
          </div>
        )}
      </section>
    </div>
  );
}
