"use client";

import { useState } from "react";
import { CloseIcon, QuoteIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import type { AnswerPart, Paper } from "@/lib/sample-results";

/** The overall answer. Each citation number opens the exact quote it came from, so it can be checked. */
export function SynthesizedAnswer({ parts, papers }: { parts: AnswerPart[]; papers: Paper[] }) {
  const { t } = useLocale();
  const [openId, setOpenId] = useState<number | null>(null);
  const open = papers.find((p) => p.id === openId);

  return (
    <section aria-labelledby="answer-title" className="rounded-xl border border-line bg-white p-6 shadow-soft sm:p-8">
      <h2 id="answer-title" className="font-display text-2xl leading-tight">
        {t.results.answerTitle}
      </h2>
      <p className="mt-1 text-sm text-muted print:hidden">{t.results.sourcesHint}</p>

      <p lang="en" dir="ltr" className="mt-5 text-[17px] leading-[1.75]">
        {parts.map((part, i) => (
          <span key={i}>
            {part.text}
            {part.cite !== undefined && (
              <button
                type="button"
                onClick={() => setOpenId(openId === part.cite ? null : part.cite!)}
                aria-expanded={openId === part.cite}
                aria-controls="answer-source"
                aria-label={t.results.citationLabel(part.cite)}
                className={`mx-0.5 inline-grid h-5 min-w-5 -translate-y-1 place-items-center rounded px-1 align-baseline text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                  openId === part.cite ? "bg-primary text-white" : "bg-highlight text-primary hover:bg-primary hover:text-white"
                }`}
              >
                {part.cite}
              </button>
            )}
          </span>
        ))}
      </p>

      <div id="answer-source" aria-live="polite">
        {open && (
          <figure className="mt-6 rounded-lg border-s-4 border-primary-hover bg-soft p-5">
            <div className="flex items-start justify-between gap-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-primary-hover uppercase">
                <QuoteIcon className="size-4" />
                {t.results.source} {open.id}
              </p>
              <button
                type="button"
                onClick={() => setOpenId(null)}
                aria-label={t.results.close}
                className="grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-white hover:text-primary"
              >
                <CloseIcon className="size-4" />
              </button>
            </div>
            <blockquote lang="en" dir="ltr" className="mt-3 font-serif text-lg leading-relaxed italic">
              “{open.quote}”
            </blockquote>
            <figcaption lang="en" dir="ltr" className="mt-3 text-sm text-muted">
              {open.title} — {open.authors}, {open.year}
            </figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}
