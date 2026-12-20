"use client";

import { useEffect, useState } from "react";
import { errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";
import { lastDays, type DateRange, type UsageReport as Report } from "@/lib/reports-api";
import { RN_TEXT } from "@/lib/rn-text";
import { DailyBars } from "./DailyBars";

const PRESETS = [7, 30, 90, 365];

/** Period picker shared by the report pages. Presets apply at once; a custom range on "Apply". */
export function RangePicker({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const { locale } = useLocale();
  const r = RN_TEXT[locale].reports;
  const preset = PRESETS.find((d) => {
    const p = lastDays(d);
    return p.from === value.from && p.to === value.to;
  });
  const [custom, setCustom] = useState(preset === undefined);
  const [draft, setDraft] = useState(value);
  const input =
    "rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-primary">{r.period}</span>
        <select
          className={input}
          value={custom ? "custom" : String(preset)}
          onChange={(e) => {
            if (e.target.value === "custom") {
              setDraft(value);
              setCustom(true);
            } else {
              setCustom(false);
              onChange(lastDays(Number(e.target.value)));
            }
          }}
        >
          {PRESETS.map((d) => (
            <option key={d} value={d}>
              {r.presets[d]}
            </option>
          ))}
          <option value="custom">{r.custom}</option>
        </select>
      </label>
      {custom && (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.from && draft.to) onChange(draft);
          }}
        >
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{r.from}</span>
            <input type="date" className={input} value={draft.from} max={draft.to} onChange={(e) => setDraft({ ...draft, from: e.target.value })} required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{r.to}</span>
            <input type="date" className={input} value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} required />
          </label>
          <Button type="submit" variant="outline">
            {r.apply}
          </Button>
        </form>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  const { locale } = useLocale();
  return (
    <Card className="p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{new Intl.NumberFormat(locale).format(value)}</p>
      <p className="mt-0.5 text-xs text-muted">{hint}</p>
    </Card>
  );
}

/** KPIs + day-by-day charts for one report. `load` decides the scope (platform or own university). */
export function UsageReport({
  range,
  load,
  showRoles = true,
}: {
  range: DateRange;
  load: (r: DateRange) => Promise<Report>;
  showRoles?: boolean;
}) {
  const { locale, t } = useLocale();
  const r = RN_TEXT[locale].reports;
  const c = ORG_TEXT[locale].common;
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      setLoading(true);
      load(range)
        .then((d) => {
          if (!live) return;
          setData(d);
          setError(null);
        })
        .catch((e) => live && setError(errorText(e, c.loadError)))
        .finally(() => live && setLoading(false));
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [range, load, c.loadError]);

  if (!data) return <ErrorNote message={error} />;
  const h = r.hints;
  const roles = Object.entries(data.users.by_role).filter(([, n]) => n > 0);

  return (
    <div className={`space-y-8 transition-opacity ${loading ? "opacity-60" : ""}`}>
      <ErrorNote message={error} />
      <section>
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{r.sections.people}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={r.kpi.users} value={data.users.total} hint={h.total} />
          <Stat label={r.kpi.newUsers} value={data.users.new} hint={h.inRange} />
          <Stat label={r.kpi.activeUsers} value={data.users.active} hint={h.inRange} />
          <Stat label={r.kpi.logins} value={data.logins.successful} hint={h.inRange} />
        </div>
        {showRoles && roles.length > 0 && (
          <p className="mt-3 text-sm text-muted">
            {r.byRole}:{" "}
            {roles.map(([role, n], i) => (
              <span key={role}>
                {i > 0 && " · "}
                <span className="text-primary">{t.roles[role as keyof typeof t.roles] ?? role}</span> {n}
              </span>
            ))}
          </p>
        )}
      </section>

      <section>
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{r.sections.research}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={r.kpi.projects} value={data.research.total_projects} hint={h.total} />
          <Stat label={r.kpi.newProjects} value={data.research.new_projects} hint={h.inRange} />
          <Stat label={r.kpi.published} value={data.research.published_total} hint={h.total} />
          <Stat label={r.kpi.pending} value={data.research.pending_now} hint={h.now} />
          <Stat label={r.kpi.requests} value={data.research.publication_requests} hint={h.inRange} />
          <Stat label={r.kpi.approved} value={data.research.approved} hint={h.inRange} />
          <Stat label={r.kpi.rejected} value={data.research.rejected} hint={h.inRange} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{r.sections.support}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={r.kpi.ticketsOpened} value={data.support.opened} hint={h.inRange} />
          <Stat label={r.kpi.ticketsResolved} value={data.support.resolved} hint={h.inRange} />
          <Stat label={r.kpi.ticketsOpen} value={data.support.open_now} hint={h.now} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{r.sections.daily}</h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-3">
          {(["new_users", "active_users", "new_projects"] as const).map((k) => (
            <DailyBars key={k} title={r.charts[k]} points={data.daily[k]} locale={locale} labels={r.chart} />
          ))}
        </div>
      </section>
    </div>
  );
}
