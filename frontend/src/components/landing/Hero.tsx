"use client";

import { useMemo } from "react";
import { useLocale } from "@/lib/locale";
import { AiPrompt } from "./AiPrompt";
import { AnswerPreview } from "./AnswerPreview";

/** The landing page's opening: one question box, and a calm look at the kind of answer it gives. */
export function Hero() {
  const { t } = useLocale();

  // One example per field, shared with the "Use cases" section below.
  const examples = useMemo(() => Object.values(t.useCases.tabs).map((tab) => tab.cards[0]), [t]);
  const questions = useMemo(() => examples.map((x) => x.question), [examples]);

  return (
    <section className="-mt-20 overflow-hidden border-b border-line bg-white">
      {/* Runs up behind the floating header. */}
      <div className="relative isolate px-4 pt-36 pb-16 text-center sm:px-8 sm:pt-40 sm:pb-24">
        {/* Quiet backdrop: a fine dot grid that fades out, and one soft blue glow behind the question box. */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10 [background-image:radial-gradient(rgb(26_73_224/0.16)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_30%,#000_35%,transparent_80%)]"
        />
        <div
          aria-hidden
          className="absolute top-[26%] left-1/2 -z-10 h-[420px] w-[min(900px,120vw)] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(78_127_246/0.22),transparent)] blur-2xl"
        />

        <div className="relative mx-auto w-full max-w-3xl">
          <h1 className="font-display text-[40px] leading-[1.04] font-extrabold tracking-[-0.035em] text-balance sm:text-[68px] rtl:leading-[1.25] rtl:tracking-normal">
            {t.hero.title1} <span className="text-accent">{t.hero.title2}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted">{t.hero.subtitle}</p>
          <AiPrompt
            large
            className="mt-9"
            label={`${t.hero.title1} ${t.hero.title2}`}
            examples={questions}
            suggestions={examples}
            submitLabel={t.hero.submit}
          />
        </div>

        <AnswerPreview question={questions[0]} className="mx-auto mt-10 max-w-4xl sm:mt-14" />
      </div>
    </section>
  );
}
