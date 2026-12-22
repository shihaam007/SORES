"use client";

import type { PlanUsage as Usage } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { PLANS_TEXT } from "@/lib/plans-text";

const KEYS = ["max_projects", "max_forms", "max_responses_per_month"] as const;

/** What my plan allows and what I have used (GET me -> plan_usage; the server enforces it). */
export function PlanUsageCard({ usage }: { usage: Usage }) {
  const { locale } = useLocale();
  const t = PLANS_TEXT[locale];
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const unlimited = usage.tier === "university" || usage.tier === "staff";
  return (
    <section aria-labelledby="usage-title" className="mb-10 rounded-2xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="usage-title" className="font-display text-lg text-primary">
          {t.usage.title}
        </h2>
        {!unlimited && <p className="text-sm text-muted">{t.usage.current(usage.plan)}</p>}
      </div>
      {unlimited ? (
        <p className="mt-2 text-sm text-muted">{usage.tier === "staff" ? t.usage.staff : t.usage.university}</p>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {KEYS.map((k) => {
            const used = usage.used[k];
            const max = usage.limits[k];
            const share = max ? Math.min(1, used / max) : 0;
            const full = max != null && used >= max;
            return (
              <li key={k}>
                <p className="text-sm text-muted">
                  {t.rows[k]}
                </p>
                <p className={`mt-1 tabular-nums text-sm font-semibold ${full ? "text-amber-800" : "text-primary"}`}>
                  {max == null ? `${fmt(used)} · ${t.unlimited}` : t.usage.of(fmt(used), fmt(max))}
                </p>
                {max != null && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-soft" aria-hidden>
                    <div className={`h-full rounded-full ${full ? "bg-amber-500" : "bg-accent"}`} style={{ width: `${Math.max(share * 100, used ? 4 : 0)}%` }} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
