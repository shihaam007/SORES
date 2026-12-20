"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon, FileIcon, PlusIcon, SearchIcon, UploadIcon } from "@/components/icons";
import { ResultsTable } from "@/components/research/ResultsTable";
import { SynthesizedAnswer } from "@/components/research/SynthesizedAnswer";
import { Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { downloadCsv, printToPdf } from "@/lib/export";
import { useLocale } from "@/lib/locale";
import { SAMPLE_ANSWER, SAMPLE_PAPERS } from "@/lib/sample-results";

export default function DashboardPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const [query, setQuery] = useState("");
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
      setPdfName(null);
      setColumns([]);
      setAddingColumn(false);
      inputRef.current?.focus();
    }
    window.addEventListener(NEW_SEARCH_EVENT, reset);
    return () => window.removeEventListener(NEW_SEARCH_EVENT, reset);
  }, []);

  function search(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setSubmitted(trimmed);
  }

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
      [c.title, c.authors, c.year, c.summary, c.findings, c.citations, ...columns],
      SAMPLE_PAPERS.map((p) => [
        p.title,
        p.authors,
        p.year,
        p.summary,
        p.findings.join("; "),
        p.citations,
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

          <p role="note" className="rounded-lg border border-highlight bg-highlight/30 px-4 py-3 text-sm print:hidden">
            {t.results.sampleBanner}
          </p>

          <div>
            <p className="text-xs font-semibold tracking-wider text-muted uppercase">{t.results.question}</p>
            <h1 dir="auto" className="mt-2 font-display text-[28px] leading-[1.15] sm:text-[36px]">
              {submitted}
            </h1>
          </div>

          <SynthesizedAnswer parts={SAMPLE_ANSWER} papers={SAMPLE_PAPERS} />

          <section aria-labelledby="papers-title" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="papers-title" className="font-display text-2xl">
                {t.results.papers(SAMPLE_PAPERS.length)}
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
            <ResultsTable
              papers={SAMPLE_PAPERS}
              customColumns={columns}
              onRemoveColumn={(name) => setColumns(columns.filter((c) => c !== name))}
            />
          </section>
        </div>
      )}
    </div>
  );
}
