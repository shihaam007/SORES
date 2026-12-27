"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FormattedText } from "@/components/chat/FormattedText";
import { BookmarkIcon, CheckIcon, CopyIcon, FileIcon } from "@/components/icons";
import { ErrorNote } from "@/components/ui";
import { getLiterature, LIT_TEXT, type LitPaper, type LitRun } from "@/lib/literature";
import { useLocale } from "@/lib/locale";
import { useSavedPapers } from "@/lib/saved-papers";

type Style = "apa" | "ieee";
const SECTIONS = ["overview", "findings", "methods", "gaps", "directions"] as const;

const surname = (name: string) => name.trim().split(/\s+/).pop() ?? "";

/** APA in-text citation for one paper: (Ali, 2021), (Ali & Omar, 2021), (Ali et al., 2021). */
function apaCite(p: LitPaper | undefined) {
  if (!p) return "";
  const a = p.authors ?? [];
  const who = a.length > 2 ? `${surname(a[0])} et al.` : a.length === 2 ? `${surname(a[0])} & ${surname(a[1])}` : a.length ? surname(a[0]) : p.title.slice(0, 30);
  return `${who}, ${p.year ?? "n.d."}`;
}

/** [1][4] stays as it is for IEEE; for APA it becomes (Ali, 2021; Omar et al., 2019). */
function cite(text: string, style: Style, papers: LitPaper[]) {
  if (style === "ieee") return text;
  return text.replace(/(?:\[\d+\])+/g, (group) => {
    const ns = [...group.matchAll(/\d+/g)].map((m) => Number(m[0]));
    const parts = ns.map((n) => apaCite(papers[n - 1])).filter(Boolean);
    return parts.length ? `(${parts.join("; ")})` : group;
  });
}

export default function LiteraturePage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useLocale();
  const x = LIT_TEXT[locale];
  const [run, setRun] = useState<LitRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [style, setStyle] = useState<Style>("apa");
  const [copied, setCopied] = useState(false);
  const { savedIds, toggle } = useSavedPapers();

  // Ask again every 2 seconds while the run is still going.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      getLiterature(id)
        .then((r) => {
          if (stop) return;
          setRun(r);
          setError(null);
          if (r.status === "running") timer = setTimeout(load, 2000);
        })
        .catch((e) => {
          if (stop) return;
          setError(e instanceof Error ? e.message : "Error");
          timer = setTimeout(load, 5000);
        });
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id]);

  async function copyRefs() {
    if (!run) return;
    const text = run.papers.map((p) => (style === "apa" ? p.apa : p.ieee)).sort((a, b) => (style === "apa" ? a.localeCompare(b) : 0)).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  if (!run) {
    return (
      <div className="mx-auto max-w-[1000px] px-4 py-10 sm:px-8">
        {error ? <ErrorNote message={error} /> : <p className="text-center text-muted">…</p>}
      </div>
    );
  }

  const done = run.status === "done";
  const refs = style === "apa" ? [...run.papers].sort((a, b) => a.apa.localeCompare(b.apa)) : run.papers;

  return (
    <div className="mx-auto max-w-[1000px] space-y-6 px-4 py-8 sm:px-8 sm:py-10">
      <div>
        <Link href="/research" className="text-sm text-muted hover:text-primary">
          ← {x.back}
        </Link>
        <p className="mt-3 text-xs font-semibold tracking-wide text-accent uppercase rtl:tracking-normal">{x.eyebrow}</p>
        <h1 className="mt-1 font-display text-2xl leading-tight break-words sm:text-3xl" dir="auto">
          {run.title}
        </h1>
      </div>
      <ErrorNote message={error} />

      {/* the 9 steps */}
      {!done && (
        <section className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6" aria-live="polite">
          <ol className="space-y-2.5">
            {x.steps.map((label, i) => {
              const n = i + 1;
              const state = n < run.stage ? "done" : n === run.stage ? (run.status === "failed" ? "failed" : "active") : "todo";
              return (
                <li key={label} className="flex items-center gap-3 text-sm">
                  <span
                    className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      state === "done"
                        ? "bg-accent text-on-accent"
                        : state === "active"
                          ? "animate-pulse bg-soft text-accent ring-2 ring-accent"
                          : state === "failed"
                            ? "bg-red-100 text-red-700"
                            : "bg-soft text-muted"
                    }`}
                  >
                    {state === "done" ? <CheckIcon className="size-4" /> : state === "failed" ? "!" : n}
                  </span>
                  <span className={state === "todo" ? "text-muted" : "font-medium text-primary"}>{label}</span>
                </li>
              );
            })}
          </ol>
          {run.status === "running" ? (
            <p className="mt-4 text-sm text-muted">{x.running}</p>
          ) : (
            <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {x.failed} {x.retryHint}
            </p>
          )}
        </section>
      )}

      {done && (
        <>
          {/* what was searched and found */}
          <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
            <p className="text-sm font-medium tabular-nums">{x.stats(run.collected, run.unique, run.papers.length)}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="text-muted">{x.sources}:</span>
              {(
                [
                  [x.openalex, run.sources.openalex],
                  [x.crossref, run.sources.crossref],
                  [x.scholar, run.sources.google_scholar],
                ] as const
              ).map(([name, n]) => (
                <span key={name} className={`rounded-full px-2.5 py-0.5 ${n == null ? "bg-soft text-muted" : "bg-highlight/40 text-primary"}`}>
                  {name}: {n == null ? x.skipped : n}
                </span>
              ))}
            </div>
            {!!run.keywords.keywords?.length && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted">{x.keywords}:</span>
                {run.keywords.keywords.map((k) => (
                  <span key={k} className="rounded-md bg-soft px-2 py-0.5">
                    {k}
                  </span>
                ))}
                {!!run.keywords.synonyms?.length && <span className="ms-2 text-muted">{x.synonyms}:</span>}
                {run.keywords.synonyms?.map((k) => (
                  <span key={k} className="rounded-md border border-line px-2 py-0.5">
                    {k}
                  </span>
                ))}
              </div>
            )}
            {run.keywords.boolean_query && (
              <p className="text-xs">
                <span className="text-muted">{x.boolean}: </span>
                <code className="rounded bg-soft px-1.5 py-0.5 break-words" dir="ltr">
                  {run.keywords.boolean_query}
                </code>
              </p>
            )}
          </section>

          {/* citation style */}
          <div role="group" className="flex justify-end gap-1">
            {(["apa", "ieee"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={style === s}
                onClick={() => setStyle(s)}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-muted uppercase hover:text-primary aria-pressed:bg-soft aria-pressed:text-accent"
              >
                {s}
              </button>
            ))}
          </div>

          {/* analysis */}
          <section className="space-y-5 rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6" dir="auto">
            {SECTIONS.filter((k) => run.analysis[k]).map((k) => (
              <div key={k}>
                <h2 className="mb-2 font-display text-lg">{x.sections[k]}</h2>
                <div className="text-[15px] leading-relaxed">
                  <FormattedText text={cite(run.analysis[k] ?? "", style, run.papers)} />
                </div>
              </div>
            ))}
            <p className="border-t border-line pt-3 text-xs text-muted">{x.aiNote(run.provider || "AI")}</p>
          </section>

          {/* papers */}
          <section>
            <h2 className="mb-3 font-display text-lg">{x.papersTitle}</h2>
            <ol className="space-y-3">
              {run.papers.map((p) => {
                const isSaved = savedIds.has(p.id);
                return (
                  <li key={p.n} id={`paper-${p.n}`} className="rounded-xl border border-line bg-white p-4 shadow-soft">
                    <div className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-soft text-xs font-bold text-accent">{p.n}</span>
                      <div className="min-w-0 flex-1">
                        <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-medium break-words text-primary hover:underline" dir="auto">
                          {p.title}
                        </a>
                        <p className="mt-0.5 text-xs text-muted">
                          {[p.authors.slice(0, 3).join(", ") + (p.authors.length > 3 ? " et al." : ""), p.year, p.venue, x.citations(p.citations)].filter(Boolean).join(" · ")}
                        </p>
                        {p.read_from && (
                          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] ${p.read_from === "title" ? "bg-amber-50 text-amber-800" : "bg-soft text-muted"}`}>
                            {x.readFrom[p.read_from]}
                          </span>
                        )}
                        {(p.finding || p.method || p.gap) && (
                          <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-3" dir="auto">
                            {(
                              [
                                [x.finding, p.finding],
                                [x.method, p.method],
                                [x.gap, p.gap],
                              ] as const
                            )
                              .filter(([, v]) => v)
                              .map(([k, v]) => (
                                <div key={k} className="contents">
                                  <dt className="font-medium text-muted">{k}</dt>
                                  <dd>{v}</dd>
                                </div>
                              ))}
                          </dl>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        {p.id && (
                          <button
                            type="button"
                            onClick={() => toggle(p)}
                            aria-pressed={isSaved}
                            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium hover:bg-soft aria-pressed:border-accent aria-pressed:text-accent"
                          >
                            <BookmarkIcon className="size-3.5" />
                            {isSaved ? x.saved : x.save}
                          </button>
                        )}
                        {p.pdf_url && (
                          <a href={p.pdf_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-muted hover:text-primary">
                            <FileIcon className="size-3.5" />
                            {x.pdf}
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* references */}
          <section className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-lg">
                {x.references} <span className="text-sm text-muted uppercase">({style})</span>
              </h2>
              <button type="button" onClick={copyRefs} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-soft">
                {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                {copied ? x.copied : x.copy}
              </button>
            </div>
            <ul className="space-y-2 text-sm leading-relaxed" dir="ltr">
              {refs.map((p) => (
                <li key={p.n} className={style === "apa" ? "ps-6 -indent-6 break-words" : "break-words"}>
                  {style === "apa" ? p.apa : p.ieee}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
