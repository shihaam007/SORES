"use client";

import { RobotMark } from "@/components/Logo";
import { useLocale } from "@/lib/locale";

/** A still example of an AI answer, shown alongside the question box. */
export function AnswerPreview({ question, className = "" }: { question: string; className?: string }) {
  const { t } = useLocale();
  const p = t.hero.preview;

  return (
    <figure
      className={`step-enter overflow-hidden rounded-3xl border border-line bg-white text-start shadow-[0_40px_90px_-40px_rgb(26_73_224/0.45)] [animation-delay:150ms] ${className}`}
    >
      <figcaption className="flex items-center gap-3 bg-ink px-5 py-4 text-sm font-semibold text-white sm:px-6">
        <RobotMark className="w-6 text-accent-light" />
        SORES AI
        <span className="ms-auto text-xs font-medium text-highlight">{p.label}</span>
      </figcaption>
      <div className="px-5 py-5 sm:px-6 sm:py-6">
        <p className="mb-4 border-s-2 border-accent ps-4 font-display text-lg leading-snug font-bold text-primary sm:text-xl">
          {question}
        </p>
        <p className="max-w-[68ch] text-[15px] leading-relaxed sm:text-base">{p.summary}</p>

        <p className="mt-6 text-sm font-semibold text-muted">{p.evidenceTitle}</p>
        <div className="mt-3 overflow-hidden rounded-2xl border border-line-soft">
          <div className="hidden grid-cols-[1.1fr_0.8fr_1.2fr] gap-4 bg-page/60 px-4 py-2.5 text-xs font-semibold text-muted sm:grid">
            <span>{p.cols.evidence}</span>
            <span>{p.cols.setting}</span>
            <span>{p.cols.finding}</span>
          </div>
          <ul>
            {p.rows.map((row, i) => (
              <li
                key={row.evidence}
                style={{ animationDelay: `${350 + i * 120}ms` }}
                className="step-enter grid gap-1 border-t border-line-soft px-4 py-3 text-sm first:border-t-0 sm:grid-cols-[1.1fr_0.8fr_1.2fr] sm:gap-4 sm:first:border-t"
              >
                <span className="font-semibold">{row.evidence}</span>
                <span className="text-muted">{row.setting}</span>
                <span className="flex items-start gap-2">
                  <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                  {row.finding}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-4 text-xs text-muted">{p.note}</p>
      </div>
    </figure>
  );
}
