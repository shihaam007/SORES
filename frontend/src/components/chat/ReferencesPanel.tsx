"use client";

// The chat's References panel (right side, Consensus style): one card per paper the selected answer cites.
// Everything shown comes from the paper's metadata and abstract; a missing PDF is shown as unavailable,
// never as a made-up link.

import { useEffect, useState } from "react";
import { BookIcon, BookmarkIcon, CloseIcon, CopyIcon, DownloadIcon, FileIcon, QuoteIcon } from "@/components/icons";
import type { ChatPaper } from "@/lib/chat";
import { useSavedPapers } from "@/lib/saved-papers";
import type { ChatRefsText } from "./chat-text";

function citation(p: ChatPaper) {
  const authors = p.authors.length ? p.authors.join(", ") : "";
  const parts = [authors && `${authors} (${p.year ?? "n.d."}).`, `${p.title}.`, p.venue && `${p.venue}.`, p.doi ? `https://doi.org/${p.doi}` : p.url];
  return parts.filter(Boolean).join(" ");
}

function csvCell(v: unknown) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // never a formula in Excel
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadCsv(papers: ChatPaper[]) {
  const head = ["n", "title", "authors", "year", "venue", "doi", "url", "citations", "study_type", "key_takeaway"];
  const rows = papers.map((p) => [p.n, p.title, p.authors.join("; "), p.year, p.venue, p.doi, p.url, p.citations, p.study_type, p.takeaway]);
  const csv = "\ufeff" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "sores-references.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const chip = "inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-primary";
const action =
  "inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-50";

function Card({ p, active, saved, onSave, x }: { p: ChatPaper; active: boolean; saved: boolean; onSave: () => void; x: ChatRefsText }) {
  const [showQuotes, setShowQuotes] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = p.url || (p.doi ? `https://doi.org/${p.doi}` : "");
  const firstAuthor = p.authors.filter((a) => a !== "et al.")[0];

  async function copy() {
    try {
      await navigator.clipboard.writeText(citation(p));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  return (
    <li id={`chat-ref-${p.n}`} className={`scroll-mt-4 border-b border-line px-4 py-4 transition-colors last:border-b-0 ${active ? "bg-highlight/30" : ""}`}>
      <div className="flex gap-2.5">
        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded bg-soft text-[11px] font-semibold tabular-nums text-muted">{p.n}</span>
        <div className="min-w-0 flex-1">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="font-semibold leading-snug text-primary hover:underline">
              {p.title}
            </a>
          ) : (
            <p className="font-semibold leading-snug">{p.title}</p>
          )}

          {p.takeaway && (
            <p className="mt-2 text-sm leading-relaxed text-primary/90">
              <span className="me-1.5 font-mono text-[11px] font-semibold tracking-wide text-muted uppercase rtl:tracking-normal">{x.keyTakeaway} ·</span>
              {p.takeaway}
            </p>
          )}

          {(p.quotes.length > 0 || p.study_type) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {p.quotes.length > 0 && (
                <button type="button" onClick={() => setShowQuotes((v) => !v)} aria-expanded={showQuotes} className={`${chip} hover:bg-soft`}>
                  <QuoteIcon className="size-3" />
                  {x.quotes(p.quotes.length)}
                </button>
              )}
              {p.study_type && <span className={`${chip} border-amber-200 bg-amber-50 text-amber-800`}>{p.study_type}</span>}
            </div>
          )}
          {showQuotes && (
            <ul className="mt-2 space-y-1.5">
              {p.quotes.map((q) => (
                <li key={q} className="border-s-2 border-accent/50 ps-2.5 text-sm text-muted italic">
                  “{q}”
                </li>
              ))}
            </ul>
          )}

          <p className="mt-2.5 text-xs text-muted tabular-nums">
            {[p.year, x.citations(p.citations), firstAuthor && `${firstAuthor}${p.authors.length > 1 ? " et al." : ""}`].filter(Boolean).join(" · ")}
          </p>
          {p.venue && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted italic">
              <BookIcon className="size-3.5 shrink-0" />
              <span className="truncate">{p.venue}</span>
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {p.pdf_url ? (
              <a href={p.pdf_url} target="_blank" rel="noopener noreferrer" className={action}>
                <FileIcon className="size-3.5" />
                {x.pdf}
              </a>
            ) : (
              <span className={`${action} cursor-not-allowed opacity-45`} title={x.noPdf} aria-disabled="true">
                <FileIcon className="size-3.5" />
                {x.pdf}
              </span>
            )}
            <button type="button" onClick={onSave} disabled={!p.id} aria-pressed={saved} className={`${action} ${saved ? "border-accent text-accent" : ""}`}>
              <BookmarkIcon className="size-3.5" />
              {saved ? x.saved : x.save}
            </button>
            <button type="button" onClick={copy} className={action}>
              <CopyIcon className="size-3.5" />
              {copied ? x.copied : x.copyCitation}
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

function Skeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {[0, 1, 2].map((i) => (
        <li key={i} className="animate-pulse space-y-2.5 px-4 py-4">
          <div className="h-4 w-4/5 rounded bg-soft" />
          <div className="h-3 w-full rounded bg-soft" />
          <div className="h-3 w-11/12 rounded bg-soft" />
          <div className="h-3 w-1/2 rounded bg-soft" />
        </li>
      ))}
    </ul>
  );
}

export function ReferencesPanel({
  papers,
  results,
  loading,
  active,
  open,
  onClose,
  x,
}: {
  papers: ChatPaper[] | null; // null: no answer selected yet
  results: number;
  loading: boolean;
  active: number | null;
  open: boolean; // small screens: shown as an overlay only when open
  onClose: () => void;
  x: ChatRefsText;
}) {
  const { savedIds, toggle, error } = useSavedPapers();
  const [copiedAll, setCopiedAll] = useState(false);
  const list = papers ?? [];

  useEffect(() => {
    if (active == null) return;
    document.getElementById(`chat-ref-${active}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [active, papers]);

  return (
    <aside
      aria-label={x.references}
      className={`${open ? "fixed inset-0 z-40 flex" : "hidden"} flex-col bg-white lg:static lg:z-auto lg:flex lg:w-[400px] lg:shrink-0 lg:rounded-2xl lg:border lg:border-line xl:w-[440px]`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="font-display text-lg font-semibold">{x.references}</h2>
        <button type="button" onClick={onClose} aria-label={x.close} className="rounded-lg p-1.5 text-muted hover:bg-soft lg:hidden">
          <CloseIcon className="size-5" />
        </button>
      </div>
      {!loading && list.length > 0 && results > 0 && (
        <p className="border-b border-line px-4 py-2 text-sm">
          <span className="font-semibold">{x.results}</span> <span className="font-mono text-muted tabular-nums">{results.toLocaleString()}</span>
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <Skeleton />
        ) : list.length ? (
          <ul>
            {list.map((p) => (
              <Card key={`${p.n}-${p.id || p.doi}`} p={p} active={active === p.n} saved={!!p.id && savedIds.has(p.id)} onSave={() => void toggle(p)} x={x} />
            ))}
          </ul>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-muted">{papers ? x.noRefs : x.pick}</p>
        )}
      </div>
      {!!error && <p className="border-t border-line px-4 py-2 text-xs text-red-700">{x.saveFailed}</p>}

      {!loading && list.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          <button
            type="button"
            className={action}
            onClick={() => list.filter((p) => p.id && !savedIds.has(p.id)).forEach((p) => void toggle(p))}
            disabled={list.every((p) => !p.id || savedIds.has(p.id))}
          >
            <BookmarkIcon className="size-3.5" />
            {x.saveAll}
          </button>
          <button type="button" className={action} onClick={() => downloadCsv(list)}>
            <DownloadIcon className="size-3.5" />
            {x.extract}
          </button>
          <button
            type="button"
            className={action}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(list.map((p) => `[${p.n}] ${citation(p)}`).join("\n"));
                setCopiedAll(true);
                setTimeout(() => setCopiedAll(false), 1500);
              } catch {
                /* clipboard blocked */
              }
            }}
          >
            <CopyIcon className="size-3.5" />
            {copiedAll ? x.copied : x.copyAll}
          </button>
        </div>
      )}
    </aside>
  );
}
