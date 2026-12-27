"use client";

import { LinkIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import type { ThesisPaper } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";

/** The verified papers of a thesis: source, DOI/link, open access, why it fits, keep or remove. */
export function PaperList({
  papers,
  tx,
  editable,
  busy,
  onToggle,
}: {
  papers: ThesisPaper[];
  tx: WorkText;
  editable: boolean;
  busy: string | null;
  onToggle: (p: ThesisPaper) => void;
}) {
  return (
    <ul className="space-y-3">
      {papers.map((p) => (
        <li
          key={p.id}
          id={`paper-${p.number}`}
          className={`rounded-xl border bg-white p-4 shadow-soft sm:p-5 ${p.included ? "border-line" : "border-dashed border-line opacity-70"}`}
        >
          <div className="flex flex-wrap items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-soft text-sm font-semibold tabular-nums text-primary">{p.number}</span>
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug text-primary">{p.title}</p>
              <p className="mt-1 text-sm text-muted">
                {[p.authors.slice(0, 3).join(", ") + (p.authors.length > 3 ? " et al." : ""), p.year, p.venue].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="rounded-full bg-highlight px-2 py-0.5 font-medium text-accent">{tx.papers.source[p.source]}</span>
                {p.is_open_access && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">{tx.papers.openAccess}</span>}
                {p.has_fulltext && <span className="rounded-full bg-line-soft px-2 py-0.5 text-muted">{tx.papers.fullText}</span>}
                {p.added_by === "student_doi" && <span className="rounded-full bg-line-soft px-2 py-0.5 text-muted">{tx.papers.byYou}</span>}
                {!p.included && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-900">{tx.papers.removed}</span>}
              </div>
              {p.reason && (
                <p className="mt-2 text-sm text-primary">
                  <span className="text-muted">{tx.papers.why}</span> {p.reason}
                </p>
              )}
              {p.abstract && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-muted hover:text-primary">{tx.papers.abstract}</summary>
                  <p className="mt-1.5 leading-relaxed text-primary">{p.abstract}</p>
                </details>
              )}
              {(p.url || p.doi) && (
                <a
                  href={p.doi ? `https://doi.org/${p.doi}` : p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 break-all text-sm font-medium text-accent hover:underline"
                >
                  <LinkIcon className="size-3.5 shrink-0" />
                  {p.doi ? `doi.org/${p.doi}` : p.url}
                </a>
              )}
            </div>
            {editable && (
              <Button variant={p.included ? "ghost" : "outline"} size="sm" disabled={busy === p.id} onClick={() => onToggle(p)}>
                {p.included ? tx.papers.remove : tx.papers.restore}
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
