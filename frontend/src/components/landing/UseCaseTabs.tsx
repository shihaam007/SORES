"use client";

import { useRef, useState } from "react";
import type { Messages } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

type TabKey = keyof Messages["useCases"]["tabs"];
const TABS: TabKey[] = ["health", "education", "business", "public"];

export function UseCaseTabs() {
  const { t, locale } = useLocale();
  const [active, setActive] = useState<TabKey>("health");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    // Arrow keys follow reading direction: in Arabic, "next" is to the left.
    const forward = locale === "ar" ? "ArrowLeft" : "ArrowRight";
    const back = locale === "ar" ? "ArrowRight" : "ArrowLeft";
    let next = -1;
    if (e.key === forward) next = (i + 1) % TABS.length;
    else if (e.key === back) next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setActive(TABS[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={t.useCases.tablistLabel}
        className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1 shadow-soft sm:inline-flex"
      >
        {TABS.map((key, i) => {
          const selected = key === active;
          return (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`tab-${key}`}
              aria-selected={selected}
              aria-controls={`panel-${key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(key)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                selected ? "bg-ink text-white shadow-soft" : "text-muted hover:bg-soft hover:text-primary"
              }`}
            >
              {t.useCases.tabs[key].label}
            </button>
          );
        })}
      </div>

      {TABS.map((key) => (
        <div
          key={key}
          role="tabpanel"
          id={`panel-${key}`}
          aria-labelledby={`tab-${key}`}
          hidden={key !== active}
          className="mt-6 grid gap-4 md:grid-cols-3"
        >
          {t.useCases.tabs[key].cards.map((card) => (
            <article
              key={card.title}
              className="flex flex-col rounded-xl border border-line bg-white p-6 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-lift"
            >
              <span className="w-fit rounded-md bg-highlight/60 px-2 py-0.5 text-xs font-medium text-primary">
                {t.useCases.tabs[key].label}
              </span>
              <h3 className="mt-4 font-display text-xl leading-snug">{card.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">“{card.question}”</p>
            </article>
          ))}
        </div>
      ))}
    </div>
  );
}
