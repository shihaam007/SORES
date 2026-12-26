"use client";

import { useEffect, useMemo, useState } from "react";
import { DownloadIcon, FileIcon, TrashIcon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import {
  deleteResponse,
  downloadAnswerFile,
  getResults,
  listResponses,
  type AnswerValue,
  type FileAnswer,
  type FormDetail,
  type FormResponseRow,
  type FormResults,
  type Question,
  type QuestionSummary,
} from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import type { Locale } from "@/lib/i18n";
import { AnalyzePanel } from "./AnalyzePanel";
import { DataExtract } from "./DataExtract";
import { OfflineStatus } from "./OfflineStatus";
import { PlsSem } from "./PlsSem";
import { gpsPoint, mapLink } from "./QuestionField";
import { CopyChartButton, PIE_COLORS, PieChart, type ChartSpec } from "./charts";
import { IconButton, Tabs, fieldBase } from "./parts";

type View = "summary" | "question" | "individual" | "analyze" | "stats" | "pls" | "table";

const LAYOUT_TEXT: Record<Locale, { plsTab: string; statGraph: string; statHint: string; statEmpty: string; more: (n: number) => string }> = {
  en: { plsTab: "SmartPLS Diagram", statGraph: "Statistic Graph", statHint: "Quick view of every choice question.", statEmpty: "No choice questions to chart yet.", more: (n) => `+${n} more` },
  so: { plsTab: "Jaantuska SmartPLS", statGraph: "Garaafka Tirakoobka", statHint: "Muuqaal degdeg ah oo su'aal kasta oo doorasho ah.", statEmpty: "Weli ma jiraan su'aalo doorasho ah oo la sawiro.", more: (n) => `+${n} kale` },
  ar: { plsTab: "مخطط SmartPLS", statGraph: "الرسم الإحصائي", statHint: "نظرة سريعة على كل أسئلة الاختيار.", statEmpty: "لا توجد أسئلة اختيار لرسمها بعد.", more: (n) => `+${n} أخرى` },
};

const fmtDate = (iso: string, locale: Locale, withTime = true) =>
  new Intl.DateTimeFormat(locale === "so" ? "en-GB" : locale, {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(new Date(iso));

export function ResponsesPanel({ form, t, locale }: { form: FormDetail; t: FormsText; locale: Locale }) {
  const [view, setView] = useState<View>("summary");
  const [results, setResults] = useState<FormResults | null>(null);
  const [rows, setRows] = useState<FormResponseRow[] | null>(null);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const questions = useMemo(() => form.sections.flatMap((s) => s.questions), [form.sections]);
  const canDelete = form.role !== "viewer";

  useEffect(() => {
    let cancelled = false;
    Promise.all([getResults(form.id), listResponses(form.id, 1)])
      .then(([r, list]) => {
        if (cancelled) return;
        setResults(r);
        setRows(list.results);
        setCount(list.count);
        setHasMore(!!list.next);
        setPage(1);
        setError(null);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : t.common.error));
    return () => {
      cancelled = true;
    };
  }, [form.id, reload, t.common.error]);

  async function more() {
    try {
      const list = await listResponses(form.id, page + 1);
      setRows((r) => [...(r ?? []), ...list.results]);
      setPage((p) => p + 1);
      setHasMore(!!list.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
    }
  }

  async function remove(rid: string) {
    if (!window.confirm(t.results.deleteConfirm)) return;
    try {
      await deleteResponse(form.id, rid);
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
    }
  }

  if (error && !results) return <ErrorNote message={error} />;
  if (!results || !rows) return <p className="py-10 text-center text-muted">{t.common.loading}</p>;

  return (
    <div className={`mx-auto space-y-5 ${view === "table" ? "max-w-full" : view === "analyze" ? "max-w-[1100px]" : view === "pls" ? "max-w-[1400px]" : "max-w-[900px]"}`}>
      <div className="rounded-xl border border-line bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-[28px] leading-none">{t.results.count(results.total)}</p>
            {(() => {
              // Shown always (0 before anyone opens the link, or when an older API sends no `views`).
              const views = results.views ?? 0;
              const rate = views > 0 ? Math.min(100, Math.round((results.total / views) * 100)) : 0;
              return <p className="mt-2 text-sm text-muted tabular-nums">{t.results.funnel(views, results.total, Math.max(0, views - results.total), rate)}</p>;
            })()}
            {results.quota !== null && <p className="mt-2 text-sm text-muted">{t.results.quota(results.month_used, results.quota)}</p>}
          </div>
          <DataExtract form={form} results={results} t={t} locale={locale} onError={setError} />
        </div>
        {results.held > 0 && (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{t.results.held(results.held)}</p>
        )}
        {/* Responses collected on this device while offline (e.g. field work), waiting to be sent. */}
        <div className="mt-4 empty:hidden">
          <OfflineStatus slug={form.share_slug} t={t} onSynced={() => setReload((n) => n + 1)} />
        </div>
        {results.total > 0 && (
          <div className="mt-5">
            <Tabs
              size="sm"
              label={t.tabs.responses}
              value={view}
              onChange={setView}
              tabs={[
                { key: "summary", label: t.results.summary },
                { key: "question", label: t.results.question },
                { key: "individual", label: t.results.individual },
                { key: "analyze", label: t.results.analyze },
                { key: "stats", label: LAYOUT_TEXT[locale].statGraph },
                { key: "pls", label: LAYOUT_TEXT[locale].plsTab },
                { key: "table", label: t.results.table },
              ]}
            />
          </div>
        )}
      </div>
      <ErrorNote message={error} />

      {results.total === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white p-10 text-center text-muted">{t.results.none}</p>
      ) : (
        <div role="tabpanel" id={`panel-${view}`} aria-labelledby={`tab-${view}`}>
          {view === "summary" && <Summary results={results} t={t} locale={locale} />}
          {view === "question" && <QuestionView rows={rows} count={count} questions={questions} form={form} t={t} locale={locale} hasMore={hasMore} more={more} />}
          {view === "analyze" && <AnalyzePanel results={results} questions={questions} t={t} form={form} />}
          {view === "stats" && <StatGraph results={results} t={t} locale={locale} />}
          {view === "pls" && <PlsSem form={form} questions={questions} />}
          {view === "individual" && (
            <Individual rows={rows} count={count} questions={questions} form={form} t={t} locale={locale} hasMore={hasMore} more={more} onDelete={canDelete ? remove : undefined} />
          )}
          {view === "table" && <Table rows={rows} count={count} questions={questions} form={form} t={t} locale={locale} hasMore={hasMore} more={more} />}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ summary

function Summary({ results, t, locale }: { results: FormResults; t: FormsText; locale: Locale }) {
  return (
    <div className="space-y-4">
      <Timeline data={results.timeline} t={t} locale={locale} />
      {results.questions.map((q) => (
        <SummaryCard key={q.question_id} q={q} t={t} />
      ))}
    </div>
  );
}

/** Compact "Statistic Graph": a small donut or bar list per choice question, from the summary counts. */
function StatGraph({ results, t, locale }: { results: FormResults; t: FormsText; locale: Locale }) {
  const x = LAYOUT_TEXT[locale];
  const qs = results.questions.filter((q) => q.choices && q.choices.length && q.choices.some((c) => c.count > 0));
  return (
    <section aria-labelledby="stat-graph-title" className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <h3 id="stat-graph-title" className="font-display text-lg">
        {x.statGraph}
      </h3>
      <p className="text-sm text-muted">{x.statHint}</p>
      {qs.length ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {qs.map((q) => (
            <MiniChart key={q.question_id} q={q} t={t} more={x.more} />
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">{x.statEmpty}</p>
      )}
    </section>
  );
}

function MiniChart({ q, t, more }: { q: QuestionSummary; t: FormsText; more: (n: number) => string }) {
  const choices = q.choices ?? [];
  const sum = choices.reduce((n, c) => n + c.count, 0);
  const base = Math.max(1, q.answered);
  const donut = isPie(q) && sum > 0;
  const top = donut ? choices : [...choices].sort((a, b) => b.count - a.count).slice(0, 5);
  const max = Math.max(1, ...top.map((c) => c.count));
  const C = 2 * Math.PI * 15.9155; // circumference of r = 15.9155 is 100
  // Where each slice starts, in percent of the ring.
  const starts = choices.map((_, i) => choices.slice(0, i).reduce((n, c) => n + (sum ? (c.count / sum) * 100 : 0), 0));
  return (
    <div className="min-w-0 rounded-lg border border-line p-3">
      <p className="truncate text-sm font-medium" dir="auto" title={q.label}>
        {q.label || t.common.untitledQuestion}
      </p>
      <p className="mb-2 text-xs text-muted">{t.results.answered(q.answered)}</p>
      {donut ? (
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 42 42" className="size-20 shrink-0 -rotate-90" role="img" aria-label={choices.map((c) => `${c.label}: ${c.count}`).join(", ")}>
            <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#eef2f7" strokeWidth="6" />
            {choices.map((c, i) => {
              const len = (c.count / sum) * 100;
              return (
                len > 0 && (
                  <circle key={c.id} cx="21" cy="21" r="15.9155" fill="none" stroke={PIE_COLORS[i % PIE_COLORS.length]} strokeWidth="6" strokeDasharray={`${(len / 100) * C} ${C}`} strokeDashoffset={(-starts[i] / 100) * C}>
                    <title>{`${c.label}: ${c.count} (${Math.round((c.count / base) * 100)}%)`}</title>
                  </circle>
                )
              );
            })}
          </svg>
          <ul className="min-w-0 space-y-0.5 text-xs">
            {choices.map((c, i) => (
              <li key={c.id} className="flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} aria-hidden />
                <span className="truncate" dir="auto">
                  {c.label}
                </span>
                <span className="ms-auto tabular-nums text-muted">{Math.round((c.count / base) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {top.map((c) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,5rem)_minmax(0,1fr)_auto] items-center gap-2" title={`${c.label}: ${c.count}`}>
              <span className="truncate" dir="auto">
                {c.label}
              </span>
              <span className="h-2.5 rounded-e bg-accent" style={{ width: `${Math.max(c.count ? 3 : 0, (c.count / max) * 100)}%` }} aria-hidden />
              <span className="tabular-nums text-muted">{c.count}</span>
            </li>
          ))}
          {choices.length > top.length && <li className="text-muted">{more(choices.length - top.length)}</li>}
        </ul>
      )}
    </div>
  );
}

function SummaryCard({ q, t }: { q: QuestionSummary; t: FormsText }) {
  const [bars, setBars] = useState(false);
  const spec = chartSpec(q, t, bars);
  return (
    <div className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium break-words" dir="auto">
            {q.label || t.common.untitledQuestion}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {t.types[q.type]} · {q.type === "file_upload" ? t.results.files(q.answered) : t.results.answered(q.answered)}
            {q.average != null && ` · ${t.results.average(q.average)}`}
          </p>
        </div>
        {spec && <CopyChartButton spec={spec} t={t} />}
      </div>
      {isPie(q) && (
        <div className="mt-3 flex justify-end gap-1">
          {[false, true].map((mode) => (
            <button
              key={String(mode)}
              type="button"
              aria-pressed={bars === mode}
              onClick={() => setBars(mode)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted hover:text-primary aria-pressed:bg-soft aria-pressed:text-accent"
            >
              {mode ? t.results.barChart : t.results.ringChart}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4">
        <QuestionChart q={q} t={t} bars={bars} />
      </div>
    </div>
  );
}

/** Single-choice questions with up to six options are pies; checkboxes (several answers each) and longer lists stay bars. */
const isPie = (q: QuestionSummary) => (q.type === "multiple_choice" || q.type === "dropdown") && !!q.choices && q.choices.length <= PIE_COLORS.length;

/** What "Copy chart" draws for a card; null for cards without a chart (text answers, files). */
function chartSpec(q: QuestionSummary, t: FormsText, bars = false): ChartSpec | null {
  const head = { title: q.label || t.common.untitledQuestion, subtitle: t.results.answered(q.answered), base: q.answered };
  if (q.choices) {
    const items = q.choices.map((c) => ({ label: c.label, count: c.count }));
    return { ...head, kind: q.type === "linear_scale" ? "columns" : isPie(q) && !bars ? "pie" : "bars", items };
  }
  if (q.rows && q.columns) return { ...head, kind: "grid", columns: q.columns.map((c) => c.label), rows: q.rows.map((r) => ({ label: r.label, counts: r.counts })) };
  return null;
}

function QuestionChart({ q, t, bars = false }: { q: QuestionSummary; t: FormsText; bars?: boolean }) {
  if (q.choices) {
    const max = Math.max(1, ...q.choices.map((c) => c.count));
    const base = Math.max(1, q.answered);
    if (q.type === "linear_scale") return <Columns items={q.choices} max={max} base={base} />;
    if (isPie(q) && !bars) return <PieChart items={q.choices} base={q.answered} />;
    return (
      <ul className="space-y-2.5">
        {q.choices.map((c) => {
          const pct = Math.round((c.count / base) * 100);
          return (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-3 text-sm sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <span className="break-words whitespace-pre-line" dir="auto">
                {c.label}
              </span>
              <span className="group relative flex items-center gap-2" title={`${c.label}: ${c.count} (${pct}%)`}>
                <span className="h-5 min-w-0 rounded-e bg-accent transition-[width]" style={{ width: `${Math.max(c.count ? 2 : 0, (c.count / max) * 85)}%` }} aria-hidden />
                <span className="shrink-0 tabular-nums text-primary">
                  {c.count}
                  <span className="text-xs text-muted"> ({pct}%)</span>
                </span>
                <span className="pointer-events-none absolute -top-8 start-0 z-10 hidden rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white shadow-lift group-hover:block">
                  {c.count} · {pct}%
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    );
  }
  if (q.rows && q.columns) {
    const max = Math.max(1, ...q.rows.flatMap((r) => r.counts));
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th />
              {q.columns.map((c) => (
                <th key={c.id} scope="col" className="px-2 pb-1 text-center font-normal text-muted" dir="auto">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="pe-3 text-start font-normal" dir="auto">
                  {r.label}
                </th>
                {r.counts.map((n, i) => (
                  <td
                    key={i}
                    title={`${r.label} · ${q.columns![i].label}: ${n}`}
                    className={`h-9 min-w-14 rounded text-center tabular-nums ${n / max > 0.55 ? "text-white" : "text-primary"}`}
                    style={{ background: `color-mix(in srgb, var(--color-accent) ${Math.round(8 + (n / max) * 82)}%, white)` }}
                  >
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (q.points) {
    if (!q.points.length) return <p className="text-sm text-muted">{t.results.noAnswer}</p>;
    return (
      <div>
        <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase rtl:tracking-normal">{t.results.latest}</p>
        <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
          {q.points.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-3 rounded-lg bg-soft px-3 py-2">
              <span className="tabular-nums" dir="ltr">
                {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
              </span>
              {p.accuracy !== undefined && <span className="text-muted">{t.gps.accuracy(Math.round(p.accuracy))}</span>}
              <a href={mapLink(p)} target="_blank" rel="noopener noreferrer" className="ms-auto text-primary underline-offset-2 hover:underline">
                {t.gps.map}
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (q.recent) {
    if (!q.recent.length) return <p className="text-sm text-muted">{t.results.noAnswer}</p>;
    return (
      <div>
        <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase rtl:tracking-normal">{t.results.latest}</p>
        <ul className="max-h-72 space-y-1.5 overflow-y-auto">
          {q.recent.map((r, i) => (
            <li key={i} className="rounded-lg bg-soft/60 px-3 py-2 text-sm whitespace-pre-line" dir="auto">
              {r}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return null;
}

/** Vertical columns (linear scale): baseline at the bottom, one count on each cap. */
function Columns({ items, max, base }: { items: { id: string; label: string; count: number }[]; max: number; base: number }) {
  return (
    <div className="flex h-44 items-end gap-2 border-b border-line pb-0 sm:gap-4" dir="ltr">
      {items.map((c) => {
        const pct = Math.round((c.count / base) * 100);
        return (
          <div key={c.id} className="group relative flex flex-1 flex-col items-center justify-end gap-1" title={`${c.label}: ${c.count} (${pct}%)`}>
            <span className="text-xs tabular-nums text-primary">{c.count}</span>
            <span className="w-full max-w-6 rounded-t bg-accent" style={{ height: `${(c.count / max) * 120}px` }} aria-hidden />
            <span className="absolute -bottom-6 text-xs text-muted">{c.label}</span>
            <span className="sr-only">
              {c.label}: {c.count} ({pct}%)
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Timeline({ data, t, locale }: { data: FormResults["timeline"]; t: FormsText; locale: Locale }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const first = data[0]?.date;
  const last = data[data.length - 1]?.date;
  return (
    <figure className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <figcaption className="mb-4 font-medium">{t.results.last30}</figcaption>
      <div className="flex h-28 items-end gap-[2px] border-b border-line" dir="ltr">
        {data.map((d) => (
          <div key={d.date} className="group relative flex h-full flex-1 items-end" tabIndex={0} aria-label={`${fmtDate(d.date, locale, false)}: ${d.count}`}>
            <span className="block w-full max-w-6 rounded-t bg-accent" style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : 0 }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white shadow-lift group-hover:block group-focus-visible:block">
              {fmtDate(d.date, locale, false)} · {d.count}
            </span>
          </div>
        ))}
      </div>
      {first && last && (
        <div className="mt-1.5 flex justify-between text-xs text-muted" dir="ltr">
          <span>{fmtDate(first, locale, false)}</span>
          <span>{fmtDate(last, locale, false)}</span>
        </div>
      )}
    </figure>
  );
}

// ------------------------------------------------------------------ answers as text

function labelOf(items: { id: string; label: string }[] | undefined, id: string) {
  return items?.find((i) => i.id === id)?.label ?? id;
}

export function answerText(q: Question, v: AnswerValue | undefined): string {
  if (v === undefined || v === null || v === "") return "";
  switch (q.type) {
    case "multiple_choice":
    case "dropdown":
      return labelOf(q.options.choices, String(v));
    case "checkboxes":
      return Array.isArray(v) ? (v as string[]).map((id) => labelOf(q.options.choices, id)).join(", ") : "";
    case "grid": {
      if (typeof v !== "object" || Array.isArray(v)) return "";
      return Object.entries(v as Record<string, string | string[]>)
        .map(([r, c]) => `${labelOf(q.options.rows, r)}: ${(Array.isArray(c) ? c : [c]).map((x) => labelOf(q.options.columns, x)).join(", ")}`)
        .join(" · ");
    }
    case "file_upload":
      return Array.isArray(v) ? (v as FileAnswer[]).map((f) => f.name).join(", ") : "";
    case "gps": {
      const p = gpsPoint(v);
      if (!p) return "";
      const acc = p.accuracy !== undefined ? ` (±${Math.round(p.accuracy)} m)` : "";
      return `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}${acc}${p.captured_at ? ` · ${new Date(p.captured_at).toLocaleString()}` : ""}`;
    }
    default:
      return String(v);
  }
}

function Files({ files, t }: { files: FileAnswer[]; t: FormsText }) {
  return (
    <ul className="space-y-1.5">
      {files.map((f) => (
        <li key={f.id}>
          <button
            type="button"
            onClick={() => f.url && downloadAnswerFile(f.url, f.name)}
            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-soft"
            title={`${t.results.download}: ${f.name}`}
          >
            <FileIcon className="size-4 shrink-0 text-muted" />
            <span className="truncate" dir="auto">
              {f.name}
            </span>
            <DownloadIcon className="size-4 shrink-0 text-accent" />
          </button>
        </li>
      ))}
    </ul>
  );
}

type ListProps = {
  rows: FormResponseRow[];
  count: number;
  questions: Question[];
  form: FormDetail;
  t: FormsText;
  locale: Locale;
  hasMore: boolean;
  more: () => void;
};

/** One question at a time: every answer it received, identical answers grouped with a count. */
function QuestionView({ rows, count, questions, t, hasMore, more }: ListProps) {
  const [index, setIndex] = useState(0);
  const i = Math.min(index, questions.length - 1);
  const q = questions[i];
  const groups = useMemo(() => {
    if (!q) return [];
    const map = new Map<string, { text: string; count: number; files?: FileAnswer[]; spellings?: Map<string, number> }>();
    for (const r of rows) {
      const v = r.answers[q.id];
      if (q.type === "file_upload") {
        if (Array.isArray(v) && v.length) map.set(r.id, { text: "", count: 1, files: v as FileAnswer[] });
        continue;
      }
      const text = answerText(q, v).trim();
      if (!text) continue;
      // "Amina" and " amina " are the same answer (as in the Summary's most frequent answers).
      const key = text.replace(/\s+/g, " ").toLocaleLowerCase();
      const g = map.get(key) ?? { text, count: 0, spellings: new Map<string, number>() };
      g.count += 1;
      g.spellings!.set(text, (g.spellings!.get(text) ?? 0) + 1);
      map.set(key, g);
    }
    // Show each group with the spelling most people used.
    for (const g of map.values()) {
      if (g.spellings) g.text = [...g.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [rows, q]);
  if (!q) return null;
  const answered = groups.reduce((n, g) => n + g.count, 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-4 py-3 shadow-soft">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t.results.question}</span>
          <select value={i} onChange={(e) => setIndex(Number(e.target.value))} className={`w-full ${fieldBase}`}>
            {questions.map((x, n) => (
              <option key={x.id} value={n}>
                {`${n + 1}. ${x.label || t.common.untitledQuestion}`}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" size="sm" onClick={() => setIndex(i - 1)} disabled={i === 0}>
          {t.results.previous}
        </Button>
        <span className="text-sm tabular-nums text-muted" aria-live="polite">
          {t.results.questionOf(i + 1, questions.length)}
        </span>
        <Button variant="outline" size="sm" onClick={() => setIndex(i + 1)} disabled={i >= questions.length - 1}>
          {t.results.next}
        </Button>
      </div>
      <div className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
        <h3 className="font-medium break-words" dir="auto">
          {q.label || t.common.untitledQuestion}
        </h3>
        <p className="mt-0.5 text-sm text-muted">{t.results.count(answered)}</p>
        {groups.length === 0 ? (
          <p className="mt-4 text-sm text-muted italic">{t.results.noAnswer}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {groups.map((g, n) => (
              <li key={n} className="flex items-start justify-between gap-4 py-2.5 text-[15px]">
                {g.files ? (
                  <Files files={g.files} t={t} />
                ) : (
                  <span className="min-w-0 break-words whitespace-pre-line" dir="auto">
                    {g.text}
                  </span>
                )}
                {g.count > 1 && <span className="shrink-0 rounded-full bg-soft px-2.5 py-0.5 text-xs tabular-nums text-muted">{t.results.count(g.count)}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {(hasMore || rows.length < count) && (
        <div className="flex items-center justify-between gap-3 text-sm text-muted">
          <span>{t.results.showing(rows.length, count)}</span>
          {hasMore && (
            <Button variant="outline" size="sm" onClick={more}>
              {t.results.loadMore}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Individual({ rows, count, questions, form, t, locale, hasMore, more, onDelete }: ListProps & { onDelete?: (id: string) => void }) {
  const [index, setIndex] = useState(0);
  const i = Math.min(index, rows.length - 1);
  const r = rows[i];
  const showEmail = form.settings.collect_emails !== "off" || rows.some((x) => x.respondent_email);

  async function go(n: number) {
    if (n >= rows.length && hasMore) await more();
    setIndex(n);
  }
  if (!r) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-soft">
        <Button variant="outline" size="sm" onClick={() => go(i - 1)} disabled={i === 0}>
          {t.results.previous}
        </Button>
        <span className="text-sm tabular-nums" aria-live="polite">
          {t.results.responseOf(i + 1, count)}
        </span>
        <Button variant="outline" size="sm" onClick={() => go(i + 1)} disabled={i >= count - 1}>
          {t.results.next}
        </Button>
        {onDelete && (
          <IconButton label={t.results.deleteResponse} onClick={() => onDelete(r.id)} className="ms-auto">
            <TrashIcon className="size-[18px]" />
          </IconButton>
        )}
      </div>
      <div className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">{t.results.submitted}</dt>
          <dd>{fmtDate(r.submitted_at, locale)}</dd>
          {showEmail && (
            <>
              <dt className="text-muted">{t.results.email}</dt>
              <dd dir="ltr" className="text-start">
                {r.respondent_email || "—"}
              </dd>
            </>
          )}
          <dt className="text-muted">{t.results.respondent}</dt>
          <dd>{r.respondent?.full_name ?? t.results.anonymous}</dd>
          {r.screening?.consent && (
            <>
              <dt className="text-muted">{t.respond.consent}</dt>
              <dd>{r.screening.consent === "yes" ? t.respond.yes : t.respond.no}</dd>
            </>
          )}
          {r.screening?.background && (
            <>
              <dt className="text-muted">{t.respond.background}</dt>
              <dd>{r.screening.background === "yes" ? t.respond.yes : t.respond.no}</dd>
            </>
          )}
        </dl>
      </div>
      {questions.map((q) => {
        const v = r.answers[q.id];
        return (
          <div key={q.id} className="rounded-xl border border-line bg-white p-5 shadow-soft">
            <p className="font-medium" dir="auto">
              {q.label || t.common.untitledQuestion}
            </p>
            <div className="mt-2 text-[15px]">
              {q.type === "file_upload" && Array.isArray(v) && v.length ? (
                <Files files={v as FileAnswer[]} t={t} />
              ) : answerText(q, v) ? (
                <p className="whitespace-pre-line" dir="auto">
                  {answerText(q, v)}
                  {q.type === "gps" && gpsPoint(v) && (
                    <a href={mapLink(gpsPoint(v)!)} target="_blank" rel="noopener noreferrer" className="ms-2 text-primary underline-offset-2 hover:underline">
                      {t.gps.map}
                    </a>
                  )}
                </p>
              ) : (
                <p className="text-muted italic">{t.results.noAnswer}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Table({ rows, count, questions, form, t, locale, hasMore, more }: ListProps) {
  const showEmail = form.settings.collect_emails !== "off" || rows.some((x) => x.respondent_email);
  return (
    <div className="rounded-xl border border-line bg-white shadow-soft">
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-max text-sm">
          <thead className="sticky top-0 z-10 bg-soft">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-start font-medium whitespace-nowrap">
                {t.results.submitted}
              </th>
              {showEmail && (
                <th scope="col" className="px-3 py-2.5 text-start font-medium">
                  {t.results.email}
                </th>
              )}
              {questions.map((q) => (
                <th key={q.id} scope="col" className="max-w-64 px-3 py-2.5 text-start font-medium" dir="auto">
                  <span className="line-clamp-2">{q.label || t.common.untitledQuestion}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="align-top hover:bg-soft/40">
                <td className="px-3 py-2.5 whitespace-nowrap text-muted">{fmtDate(r.submitted_at, locale)}</td>
                {showEmail && (
                  <td className="px-3 py-2.5" dir="ltr">
                    {r.respondent_email}
                  </td>
                )}
                {questions.map((q) => {
                  const v = r.answers[q.id];
                  return (
                    <td key={q.id} className="max-w-64 px-3 py-2.5" dir="auto">
                      {q.type === "file_upload" && Array.isArray(v) && v.length ? (
                        <Files files={v as FileAnswer[]} t={t} />
                      ) : (
                        <span className="line-clamp-3 whitespace-pre-line">{answerText(q, v)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted">
        <span>{t.results.showing(rows.length, count)}</span>
        {hasMore && (
          <Button variant="outline" size="sm" onClick={more}>
            {t.results.loadMore}
          </Button>
        )}
      </div>
    </div>
  );
}
