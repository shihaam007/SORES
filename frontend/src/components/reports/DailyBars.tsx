"use client";

// One-series daily column chart (dataviz rules): bars <= 24px with a 4px rounded top and a
// square baseline, 2px gaps, hairline grid, one direct label (the peak), a hover/focus tooltip,
// and a table view so no value depends on hovering. Bars use accent-bright (#4e7ff6), which
// passes 3:1 against the card surface; the hovered bar uses the darker accent.

import { useId, useState } from "react";
import type { DailyPoint } from "@/lib/reports-api";

/** Tooltip anchor: centred on the bar, except near the edges where it would be clipped. */
function tipAlign(i: number, n: number): "start" | "center" | "end" {
  const f = (i + 0.5) / n;
  return f < 0.15 ? "start" : f > 0.85 ? "end" : "center";
}

/** A round top for the y-axis; even, so the middle tick is a whole number of people. */
function niceMax(max: number) {
  if (max <= 4) return max <= 2 ? 2 : 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 4, 6, 8, 10]) if (step * pow >= max) return step * pow;
  return 10 * pow;
}

export function DailyBars({
  title,
  points,
  locale,
  labels,
}: {
  title: string;
  points: DailyPoint[];
  locale: string;
  labels: { peak: (n: string, d: string) => string; showTable: string; date: string; count: string; empty: string };
}) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const num = new Intl.NumberFormat(locale);
  const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

  const max = Math.max(0, ...points.map((p) => p.count));
  const top = niceMax(max);
  const total = points.reduce((s, p) => s + p.count, 0);
  const peakIndex = points.findIndex((p) => p.count === max);
  const dense = points.length > 120;

  return (
    <figure className="rounded-xl border border-line bg-white p-5 shadow-soft">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span id={`${id}-t`} className="text-sm font-medium">
          {title}
        </span>
        <span className="font-display text-xl font-extrabold tabular-nums">{num.format(total)}</span>
      </figcaption>

      {max === 0 ? (
        <p className="mt-6 py-8 text-center text-sm text-muted">{labels.empty}</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-muted">
            {labels.peak(num.format(max), long.format(date(points[peakIndex].date)))}
          </p>
          <div className="mt-4 flex gap-2">
            {/* y-axis ticks: text tokens, never the series colour */}
            <div className="flex h-40 flex-col justify-between text-end text-[11px] tabular-nums text-muted" aria-hidden>
              <span className="-translate-y-1/2">{num.format(top)}</span>
              <span>{num.format(top / 2)}</span>
              <span className="translate-y-1/2">0</span>
            </div>
            <div className="relative min-w-0 flex-1">
              {/* hairline grid */}
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden>
                <span className="border-t border-line-soft" />
                <span className="border-t border-line-soft" />
                <span className="border-t border-line" />
              </div>
              <ul
                aria-labelledby={`${id}-t`}
                className={`relative flex h-40 items-end ${dense ? "gap-px" : "gap-[2px]"}`}
                onPointerLeave={() => setActive(null)}
              >
                {points.map((p, i) => (
                  <li key={p.date} className="flex h-full min-w-0 flex-1 items-end justify-center">
                    {/* hit target = the whole column, taller and wider than the bar */}
                    <button
                      type="button"
                      aria-label={`${long.format(date(p.date))}: ${num.format(p.count)}`}
                      onPointerEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      className="flex h-full w-full max-w-6 items-end justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
                    >
                      <span
                        className={`block w-full rounded-t-[4px] transition-colors ${
                          active === i ? "bg-accent" : "bg-accent-bright"
                        }`}
                        style={{ height: p.count ? `max(2px, ${(p.count / top) * 100}%)` : 0 }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
              {active !== null && (
                <div
                  role="status"
                  // Inside the plot (never over the title); pinned to the near edge for the outer bars.
                  className={`pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-soft ${
                    tipAlign(active, points.length) === "center" ? "-translate-x-1/2 rtl:translate-x-1/2" : ""
                  }`}
                  style={
                    tipAlign(active, points.length) === "start"
                      ? { insetInlineStart: 0 }
                      : tipAlign(active, points.length) === "end"
                        ? { insetInlineEnd: 0 }
                        : { insetInlineStart: `${((active + 0.5) / points.length) * 100}%` }
                  }
                >
                  <strong className="block text-sm tabular-nums">{num.format(points[active].count)}</strong>
                  <span className="text-muted">{long.format(date(points[active].date))}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between text-[11px] text-muted" aria-hidden>
                <span>{day.format(date(points[0].date))}</span>
                {points.length > 2 && <span>{day.format(date(points[Math.floor(points.length / 2)].date))}</span>}
                <span>{day.format(date(points[points.length - 1].date))}</span>
              </div>
            </div>
          </div>
        </>
      )}

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-xs text-muted hover:text-primary">{labels.showTable}</summary>
        <div className="mt-2 max-h-56 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white text-muted">
              <tr>
                <th className="py-1 text-start font-medium">{labels.date}</th>
                <th className="py-1 text-end font-medium">{labels.count}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date} className="border-t border-line-soft">
                  <td className="py-1">{long.format(date(p.date))}</td>
                  <td className="py-1 text-end tabular-nums">{num.format(p.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
