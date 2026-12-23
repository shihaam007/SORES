"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, BookIcon, ChartIcon, FileIcon, FormIcon, SearchIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { researchSteps } from "./researchSteps";

const icons = [SearchIcon, FileIcon, FormIcon, ChartIcon, BookIcon];

export function ResearchMenu({ closeMobile }: { closeMobile?: () => void }) {
  const { t, locale } = useLocale();
  const copy = researchSteps[locale];
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: Event) {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [expanded]);

  function close() {
    setExpanded(false);
    closeMobile?.();
  }

  return (
    <div ref={root} className="relative" onKeyDown={event => {
      if (expanded && event.key === "Escape") {
        event.stopPropagation();
        setExpanded(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl bg-accent/7 px-4 py-3 font-semibold text-accent transition-colors hover:bg-highlight/60 min-[1220px]:px-3 min-[1220px]:py-2 min-[1220px]:text-sm">
        {t.landingNav.howItWorks}
        <svg aria-hidden viewBox="0 0 16 16" className={`size-4 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}>
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {expanded && (
        <div className="step-enter mt-2 rounded-2xl border border-line bg-white p-2 min-[1220px]:absolute min-[1220px]:start-0 min-[1220px]:top-full min-[1220px]:mt-4 min-[1220px]:w-96 min-[1220px]:shadow-[0_18px_60px_#0c276526]">
          <p className="px-3 py-2 text-sm font-semibold text-muted">{copy.title}</p>
          {copy.steps.map(([title], i) => {
            const Icon = icons[i];
            return (
              <button type="button" key={title} className="group flex w-full items-center gap-3 rounded-xl p-2 text-start text-sm font-medium transition-colors hover:bg-page focus-visible:bg-page"
                onClick={() => {
                  close();
                  const step = document.getElementById("research-step-" + i);
                  step?.click();
                  step?.focus({ preventScroll: true });
                  document.getElementById("forms")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
                }}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-page text-accent transition-colors group-hover:bg-accent group-hover:text-white"><Icon className="size-5" /></span>
                {title}
              </button>
            );
          })}
          <a href="#how-it-works" onClick={close} className="mt-2 flex items-center justify-between border-t border-line px-3 pt-3 pb-2 text-sm font-semibold text-accent">
            {t.landingNav.howItWorks}<ArrowRightIcon className="size-4 rtl:rotate-180" />
          </a>
        </div>
      )}
    </div>
  );
}
