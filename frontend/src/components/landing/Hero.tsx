"use client";

import { useCallback, useMemo, useRef } from "react";
import { useLocale } from "@/lib/locale";
import { AiPrompt } from "./AiPrompt";
import { StarField, type StarFieldHandle } from "./StarField";

/** The landing page's opening: one question box on white, with blue stars that answer the typing. */
export function Hero() {
  const { t } = useLocale();
  const stars = useRef<StarFieldHandle>(null);
  const lastPulse = useRef(0);

  // One example per field, shared with the "Use cases" section below.
  const examples = useMemo(() => Object.values(t.useCases.tabs).map((tab) => tab.cards[0]), [t]);
  const questions = useMemo(() => examples.map((x) => x.question), [examples]);

  const onExample = useCallback(() => stars.current?.pulse(0.7), []);
  const onType = useCallback(() => {
    const now = performance.now();
    if (now - lastPulse.current < 220) return;
    lastPulse.current = now;
    stars.current?.pulse(0.9);
  }, []);

  return (
    <section className="-mt-20 border-b border-line bg-white">
      {/* Runs up behind the floating header. */}
      <div className="relative isolate flex min-h-[min(100svh,860px)] flex-col items-center justify-center overflow-hidden px-4 pt-36 pb-16 text-center sm:px-8 sm:pb-20">
        <StarField ref={stars} />
        <div className="relative w-full max-w-3xl">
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
            onType={onType}
            onExample={onExample}
          />
        </div>
      </div>
    </section>
  );
}
