"use client";

import { useLocale } from "@/lib/locale";
import type { Paper } from "@/lib/papers-api";
import { PAPERS_TEXT } from "@/lib/papers-text";

export type YearRange = [number, number];

const MAX_BARS = 24;

/** When the papers on the page were published. A bar is also a filter (no new search, so no cost). */
export function YearStrip({ papers, selected, onSelect }: { papers: Paper[]; selected: YearRange | null; onSelect: (range: YearRange | null) => void }) {
  const { locale } = useLocale();
  const p = PAPERS_TEXT[locale];
  const years = papers.flatMap((x) => (x.year ? [x.year] : []));
  if (new Set(years).size < 3) return null;

  const first = Math.min(...years);
  const last = Math.max(...years);
  const step = Math.ceil((last - first + 1) / MAX_BARS);
  const bars: { range: YearRange; n: number }[] = [];
  for (let y = first; y <= last; y += step) {
    const range: YearRange = [y, Math.min(y + step - 1, last)];
    bars.push({ range, n: years.filter((v) => v >= range[0] && v <= range[1]).length });
  }
  const most = Math.max(...bars.map((b) => b.n));

  return (
    <section aria-labelledby="years-title" className="print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="years-title" className="text-sm font-semibold">{p.yearsTitle}</h2>
        {selected ? (
          <button type="button" onClick={() => onSelect(null)} className="text-sm font-medium text-primary-hover underline-offset-2 hover:underline">
            {p.clearYear}
          </button>
        ) : (
          <p className="text-sm text-muted">{p.yearsHint}</p>
        )}
      </div>
      <div dir="ltr" className="mt-3 flex h-20 items-stretch gap-1 border-b border-primary/20">
        {bars.map(({ range, n }) => {
          const on = selected?.[0] === range[0];
          const label = p.yearBar(range[0] === range[1] ? String(range[0]) : `${range[0]}–${range[1]}`, n);
          return (
            <button key={range[0]} type="button" disabled={!n} aria-pressed={on} aria-label={label} title={label}
              onClick={() => onSelect(on ? null : range)} className="group flex min-w-0 flex-1 items-end">
              <span
                style={{ height: `${n ? Math.max(8, (n / most) * 100) : 0}%` }}
                className={`w-full rounded-t-sm ${on ? "bg-ink" : selected ? "bg-accent-light group-hover:bg-accent" : "bg-accent-bright group-hover:bg-accent"}`}
              />
            </button>
          );
        })}
      </div>
      <div dir="ltr" className="mt-1.5 flex justify-between text-xs tabular-nums text-muted">
        <span>{first}</span>
        <span>{last}</span>
      </div>
    </section>
  );
}
