"use client";

import { useEffect, useState } from "react";
import { errorText } from "@/components/admin/AdminKit";
import { CloseIcon } from "@/components/icons";
import { Button, Card, ErrorNote } from "@/components/ui";
import { analyticsApi, type AnalyticsRange, type Service, type ServiceUsers, type WebsiteAnalytics } from "@/lib/analytics-api";
import { ANALYTICS_TEXT } from "@/lib/analytics-text";
import { useLocale } from "@/lib/locale";

const RANGES: AnalyticsRange[] = ["7", "30", "all"];

/** Super Admin → Website analytics: per service, Visitors (opened it) and Users (used it). */
export default function AdminAnalyticsPage() {
  const { locale } = useLocale();
  const t = ANALYTICS_TEXT[locale];
  const [range, setRange] = useState<AnalyticsRange>("30");
  const [data, setData] = useState<WebsiteAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Service | null>(null);

  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      setLoading(true);
      setError(null);
      analyticsApi
        .get(range)
        .then((d) => live && setData(d))
        .catch((e) => live && setError(errorText(e, t.loadError)))
        .finally(() => live && setLoading(false));
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [range, attempt, t.loadError]);

  const num = new Intl.NumberFormat(locale);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const shown = data && data.range === range ? data : null;
  const nobody = shown?.services.every((s) => s.visitors === 0 && s.users === 0);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{t.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t.subtitle}</p>

      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <div className="rounded-xl border border-line bg-white p-4">
          <p className="text-xs text-muted">{t.totalAccounts}</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {shown ? num.format(shown.total_accounts) : loading ? "…" : "—"}
          </p>
        </div>

        <div role="group" aria-label={t.period} className="inline-flex rounded-lg border border-line bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${range === r ? "bg-primary text-white" : "text-muted hover:text-primary"}`}
            >
              {t.ranges[r]}
            </button>
          ))}
        </div>
      </div>

      {shown && (
        <p className="mt-4 text-sm text-muted">
          {shown.tracking_since ? t.trackingSince(day.format(new Date(`${shown.tracking_since}T00:00:00`))) : t.notTracking}
        </p>
      )}

      {error && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <ErrorNote message={error} />
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {t.retry}
          </Button>
        </div>
      )}

      {nobody && <p className="mt-6 rounded-xl border border-line bg-white px-4 py-6 text-center text-muted">{t.empty}</p>}

      <Card className="mt-6 overflow-hidden" aria-busy={loading}>
        <div className="hidden grid-cols-[1fr_8rem_12rem] gap-3 border-b border-line px-4 py-3 text-sm font-medium text-muted sm:grid">
          <span>{t.service}</span>
          <span className="text-end" title={t.visitorsHint}>
            {t.visitors}
          </span>
          <span className="text-end" title={t.usersHint}>
            {t.users}
          </span>
        </div>
        <ul>
          {(shown?.services ?? []).map((s) => (
            <li
              key={s.key}
              className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-line-soft px-4 py-3 last:border-0 sm:grid-cols-[1fr_8rem_12rem] sm:items-center"
            >
              <span className="col-span-2 font-medium sm:col-span-1">{t.services[s.key]}</span>
              <span className="text-sm sm:text-end">
                <span className="text-muted sm:hidden">{t.visitors}: </span>
                <span className="tabular-nums">{num.format(s.visitors)}</span>
              </span>
              <span className="flex items-center gap-2 text-sm sm:justify-end">
                <span>
                  <span className="text-muted sm:hidden">{t.users}: </span>
                  <span className="tabular-nums">{num.format(s.users)}</span>
                </span>
                <Button variant="outline" size="sm" onClick={() => setOpen(s.key)} aria-label={t.viewUsersOf(t.services[s.key])}>
                  {t.viewUsers}
                </Button>
              </span>
            </li>
          ))}
          {!shown &&
            loading &&
            Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="border-b border-line-soft px-4 py-4 last:border-0">
                <div className="h-4 w-1/2 animate-pulse rounded bg-line-soft sm:w-1/3" />
              </li>
            ))}
        </ul>
      </Card>

      <p className="mt-4 text-xs text-muted">
        <strong className="font-medium">{t.visitors}:</strong> {t.visitorsHint} <strong className="font-medium">{t.users}:</strong> {t.usersHint}
      </p>

      {open && <UsersPanel service={open} range={range} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Side panel: the people counted in one service's Users number, for the selected period. */
function UsersPanel({ service, range, onClose }: { service: Service; range: AnalyticsRange; onClose: () => void }) {
  const { locale } = useLocale();
  const t = ANALYTICS_TEXT[locale];
  const [data, setData] = useState<ServiceUsers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      setError(null);
      analyticsApi
        .users(service, range)
        .then((d) => live && setData(d))
        .catch((e) => live && setError(errorText(e, t.usersError)));
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [service, range, attempt, t.usersError]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const num = new Intl.NumberFormat(locale);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const shown = data && data.service === service && data.range === range ? data : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label={t.close} onClick={onClose} className="absolute inset-0 bg-primary/40" />
      <aside role="dialog" aria-modal="true" aria-label={t.services[service]} className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-lift">
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-2xl">{t.services[service]}</h2>
            <p className="text-sm text-muted">
              {t.ranges[range]} · {shown ? t.usersCount(shown.count) : "…"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.close} className="grid size-9 shrink-0 place-items-center rounded-full border border-line hover:bg-soft">
            <CloseIcon className="size-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-4" aria-busy={!shown && !error}>
          {error && (
            <div className="flex flex-wrap items-center gap-3">
              <ErrorNote message={error} />
              <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {t.retry}
              </Button>
            </div>
          )}
          {!shown && !error && (
            <ul>
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="border-b border-line-soft py-4 last:border-0">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-line-soft" />
                </li>
              ))}
            </ul>
          )}
          {shown && shown.users.length === 0 && <p className="py-10 text-center text-muted">{t.noUsers}</p>}
          {shown && shown.users.length > 0 && (
            <ul>
              {shown.users.map((u) => (
                <li key={u.id} className="border-b border-line-soft py-3 last:border-0">
                  <p className="truncate font-medium" dir="auto">
                    {u.name || <span dir="ltr">{u.email}</span>}
                  </p>
                  {u.name && (
                    <p className="truncate text-sm text-muted" dir="ltr">
                      {u.email}
                    </p>
                  )}
                  <p className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted">
                    <span>
                      {t.lastUsed}: {u.last_used ? day.format(new Date(`${u.last_used}T00:00:00`)) : "-"}
                    </span>
                    <span>
                      {t.timesUsed}: <span className="tabular-nums">{u.count === null ? "-" : num.format(u.count)}</span>
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
