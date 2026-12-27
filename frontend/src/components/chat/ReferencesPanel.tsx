"use client";

// The chat's References panel (right side, Consensus style): one card per paper the selected answer cites.
// Everything shown comes from the paper's metadata and abstract; a missing PDF is shown as unavailable,
// never as a made-up link. The bottom bar acts on the ticked papers (all of them when none is ticked).

import { useEffect, useState } from "react";
import { BookIcon, BookmarkIcon, CloseIcon, CopyIcon, DownloadIcon, FileIcon, LinkIcon, QuoteIcon } from "@/components/icons";
import type { ChatPaper } from "@/lib/chat";
import { useSavedPapers } from "@/lib/saved-papers";
import type { ChatRefsText } from "./chat-text";

function citation(p: ChatPaper) {
  const authors = p.authors.length ? p.authors.join(", ") : "";
  const parts = [authors && `${authors} (${p.year ?? "n.d."}).`, `${p.title}.`, p.venue && `${p.venue}.`, p.doi ? `https://doi.org/${p.doi}` : p.url];
  return parts.filter(Boolean).join(" ");
}

/** Titles stored in CAPITALS read as shouting: shown in normal case instead. */
function displayTitle(title: string) {
  const letters = title.replace(/[^A-Za-z]/g, "");
  if (letters.length < 8 || letters !== letters.toUpperCase()) return title;
  const lower = title.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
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

const iconBtn =
  "grid size-8 place-items-center rounded-lg text-muted hover:bg-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-40";
const barBtn =
  "inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-medium shadow-soft hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-50";

function Card({
  p,
  active,
  saved,
  ticked,
  onTick,
  onSave,
  x,
}: {
  p: ChatPaper;
  active: boolean;
  saved: boolean;
  ticked: boolean;
  onTick: () => void;
  onSave: () => void;
  x: ChatRefsText;
}) {
  const [showQuotes, setShowQuotes] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = p.url || (p.doi ? `https://doi.org/${p.doi}` : "");
  const firstAuthor = p.authors.filter((a) => a !== "et al.")[0];
  const [count, ...word] = x.citations(p.citations).split(" ");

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
    <li
      id={`chat-ref-${p.n}`}
      className={`group scroll-mt-4 rounded-xl px-4 py-4 transition-colors ${active ? "bg-highlight/40 ring-1 ring-accent/30" : "hover:bg-soft/60"}`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border border-line text-xs font-semibold tabular-nums text-muted">{p.n}</span>
        <div className="min-w-0 flex-1">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="text-[15px] font-semibold leading-snug text-primary hover:underline">
              {displayTitle(p.title)}
            </a>
          ) : (
            <p className="text-[15px] font-semibold leading-snug">{displayTitle(p.title)}</p>
          )}
        </div>
        <input
          type="checkbox"
          checked={ticked}
          onChange={onTick}
          aria-label={x.select}
          className="mt-1 size-4 shrink-0 cursor-pointer rounded border-line accent-accent"
        />
      </div>

      <div className="ps-9">
        {p.takeaway && (
          <p className="mt-2 text-sm leading-relaxed text-primary/90">
            <span className="me-1 font-mono text-[11px] font-semibold tracking-wide text-primary uppercase rtl:tracking-normal">{x.keyTakeaway}</span>
            <span className="me-1 text-muted">·</span>
            {p.takeaway}
          </p>
        )}

        {(p.quotes.length > 0 || p.study_type) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {p.quotes.length > 0 && (
              <button
                type="button"
                onClick={() => setShowQuotes((v) => !v)}
                aria-expanded={showQuotes}
                className="inline-flex items-center gap-1 rounded-md bg-soft px-2 py-1 text-[11px] font-semibold text-primary hover:bg-line/60"
              >
                <QuoteIcon className="size-3" />
                {x.quotes(p.quotes.length)}
                <span aria-hidden className={`transition-transform ${showQuotes ? "rotate-90" : ""} rtl:-scale-x-100`}>›</span>
              </button>
            )}
            {p.study_type && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
                <BookIcon className="size-3" />
                {p.study_type}
              </span>
            )}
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

        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted tabular-nums">
              {p.year && <b className="font-semibold text-primary">{p.year}</b>}
              {p.year && " · "}
              <b className="font-semibold text-primary">{count}</b> {word.join(" ")}
              {firstAuthor && ` · ${firstAuthor}${p.authors.length > 1 ? " et al." : ""}`}
            </p>
            {p.venue && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted italic">
                <BookIcon className="size-3.5 shrink-0" />
                <span className="truncate">{p.venue}</span>
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <span className="flex items-center gap-0.5 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
              <button type="button" onClick={onSave} disabled={!p.id} aria-pressed={saved} title={saved ? x.saved : x.save} className={`${iconBtn} ${saved ? "text-accent" : ""}`}>
                <BookmarkIcon className="size-4" />
              </button>
              <button type="button" onClick={copy} title={copied ? x.copied : x.copyCitation} className={iconBtn}>
                {copied ? <span className="text-[10px] font-semibold">✓</span> : <CopyIcon className="size-4" />}
              </button>
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer" title={x.openPaper} className={iconBtn}>
                  <LinkIcon className="size-4" />
                </a>
              )}
            </span>
            {p.pdf_url ? (
              <a
                href={p.pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ms-1 inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-soft"
              >
                <FileIcon className="size-3.5" />
                {x.pdf}
              </a>
            ) : (
              <span title={x.noPdf} aria-disabled="true" className="ms-1 inline-flex cursor-not-allowed items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-muted/50">
                <FileIcon className="size-3.5" />
                {x.pdf}
              </span>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function Skeleton() {
  return (
    <ul aria-hidden className="space-y-2 p-2">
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
  title,
  loading,
  active,
  open,
  docked,
  onClose,
  x,
}: {
  papers: ChatPaper[] | null; // null: no answer selected yet
  results: number;
  title: string; // the question the references belong to
  loading: boolean;
  active: number | null;
  open: boolean; // small screens: an overlay, shown only when open
  docked: boolean; // large screens: the right-hand column, until closed
  onClose: () => void;
  x: ChatRefsText;
}) {
  const { savedIds, toggle, error } = useSavedPapers();
  const [copiedAll, setCopiedAll] = useState(false);
  // Ticked papers belong to one answer: another answer starts with nothing ticked.
  const [tick, setTick] = useState<{ of: ChatPaper[] | null; n: Set<number> }>({ of: null, n: new Set() });
  const ticked = tick.of === papers ? tick.n : new Set<number>();
  const list = papers ?? [];
  const chosen = ticked.size ? list.filter((p) => ticked.has(p.n)) : list;

  useEffect(() => {
    if (active == null) return;
    document.getElementById(`chat-ref-${active}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [active, papers]);

  return (
    <aside
      aria-label={x.references}
      className={`${open ? "fixed inset-0 z-40 flex" : "hidden"} ${docked ? "lg:static lg:z-auto lg:flex" : "lg:hidden"} flex-col bg-white lg:w-[440px] lg:shrink-0 lg:border-s lg:border-line xl:w-[500px]`}
    >
      <div className="flex items-center gap-2 border-b border-line px-5 py-4">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-[15px]">
          <span className="font-semibold">{x.references}</span>
          {title && (
            <>
              <span className="text-muted">/</span>
              <span className="truncate text-muted">{title}</span>
            </>
          )}
        </h2>
        <button type="button" onClick={onClose} aria-label={x.close} className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-muted hover:bg-soft">
          <CloseIcon className="size-4" />
        </button>
      </div>
      {!loading && list.length > 0 && (
        <p className="flex items-center gap-3 border-b border-line px-5 py-3 text-sm">
          <span className="font-semibold">{x.results}</span>
          <span className="font-mono text-muted tabular-nums">{(results || list.length).toLocaleString()}</span>
          {ticked.size > 0 && <span className="ms-auto text-xs text-muted">{x.selected(ticked.size)}</span>}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <Skeleton />
        ) : list.length ? (
          <ul className="space-y-1 p-2 pb-24">
            {list.map((p) => (
              <Card
                key={`${p.n}-${p.id || p.doi}`}
                p={p}
                active={active === p.n}
                saved={!!p.id && savedIds.has(p.id)}
                ticked={ticked.has(p.n)}
                onTick={() => {
                  const next = new Set(ticked);
                  if (next.has(p.n)) next.delete(p.n);
                  else next.add(p.n);
                  setTick({ of: papers, n: next });
                }}
                onSave={() => void toggle(p)}
                x={x}
              />
            ))}
          </ul>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-muted">{papers ? x.noRefs : x.pick}</p>
        )}
      </div>
      {!!error && <p className="border-t border-line px-5 py-2 text-xs text-red-700">{x.saveFailed}</p>}

      {!loading && list.length > 0 && (
        <div className="relative border-t border-line bg-white/95 px-4 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className={barBtn}
              onClick={() => chosen.filter((p) => p.id && !savedIds.has(p.id)).forEach((p) => void toggle(p))}
              disabled={chosen.every((p) => !p.id || savedIds.has(p.id))}
            >
              <BookmarkIcon className="size-4" />
              {x.save}
            </button>
            <button type="button" className={barBtn} onClick={() => downloadCsv(chosen)}>
              <DownloadIcon className="size-4" />
              {x.extract}
            </button>
            <details className="relative">
              <summary className={`${barBtn} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                {x.more}
                <span aria-hidden className="text-muted">▾</span>
              </summary>
              <div className="absolute bottom-full z-10 mb-2 w-56 rounded-xl border border-line bg-white p-1 shadow-lift end-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-soft"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(chosen.map((p) => `[${p.n}] ${citation(p)}`).join("\n"));
                      setCopiedAll(true);
                      setTimeout(() => setCopiedAll(false), 1500);
                    } catch {
                      /* clipboard blocked */
                    }
                  }}
                >
                  <CopyIcon className="size-4" />
                  {copiedAll ? x.copied : x.copyAll}
                </button>
              </div>
            </details>
          </div>
        </div>
      )}
    </aside>
  );
}
