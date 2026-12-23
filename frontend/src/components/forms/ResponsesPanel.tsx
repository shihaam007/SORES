"use client";

import { useEffect, useMemo, useState } from "react";
import { DownloadIcon, FileIcon, TrashIcon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import {
  deleteResponse,
  downloadAnswerFile,
  exportCsv,
  exportXlsx,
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
import { IconButton, Tabs } from "./parts";

type View = "question" | "summary" | "analyze" | "individual" | "table";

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

  const [exporting, setExporting] = useState<"xlsx" | "csv" | null>(null);
  async function download(kind: "xlsx" | "csv") {
    setExporting(kind);
    try {
      await (kind === "xlsx" ? exportXlsx : exportCsv)(form.id, form.title);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
    } finally {
      setExporting(null);
    }
  }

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
    <div className={`mx-auto space-y-5 ${view === "table" ? "max-w-full" : view === "analyze" ? "max-w-[1100px]" : "max-w-[900px]"}`}>
      <div className="rounded-xl border border-line bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-[28px] leading-none">{t.results.count(results.total)}</p>
            {results.quota !== null && <p className="mt-2 text-sm text-muted">{t.results.quota(results.month_used, results.quota)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => download("xlsx")} disabled={!results.total || exporting !== null}>
              <DownloadIcon className="size-4" />
              {exporting === "xlsx" ? t.common.loading : t.results.exportExcel}
            </Button>
            <Button variant="outline" onClick={() => download("csv")} disabled={!results.total || exporting !== null} aria-label={t.results.export}>
              <DownloadIcon className="size-4" />
              {exporting === "csv" ? t.common.loading : t.results.exportCsv}
            </Button>
          </div>
        </div>
        {results.held > 0 && (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{t.results.held(results.held)}</p>
        )}
        {results.total > 0 && (
          <div className="mt-5">
            <Tabs
              size="sm"
              label={t.tabs.responses}
              value={view}
              onChange={setView}
              tabs={[
                { key: "summary", label: t.results.summary },
                { key: "question", label: t.builder.question },
                { key: "individual", label: t.results.individual },
                { key: "analyze", label: t.results.analyze },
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
          {view === "question" && <QuestionView results={results} questions={questions} rows={rows} t={t} more={more} hasMore={hasMore} />}
          {view === "analyze" && <AnalyzePanel results={results} questions={questions} t={t} />}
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
        <div key={q.question_id} className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
          <h3 className="font-medium" dir="auto">
            {q.label || t.common.untitledQuestion}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {t.types[q.type]} · {q.type === "file_upload" ? t.results.files(q.answered) : t.results.answered(q.answered)}
            {q.average != null && ` · ${t.results.average(q.average)}`}
          </p>
          <div className="mt-4">
            <Distribution q={q} t={t} />
          </div>
        </div>
      ))}
    </div>
  );
}

function QuestionView({ results, questions, rows, t, more, hasMore }: {
  results: FormResults; questions: Question[]; rows: FormResponseRow[]; t: FormsText; more: () => Promise<void>; hasMore: boolean;
}) {
  const [index, select] = useState(0);
  const [loading, setLoading] = useState(false);
  const q = results.questions[index];
  const field = questions.find(item => item.id === q?.question_id);
  if (!q || !field) return <p>{t.results.noAnswer}</p>;
  return <section className="space-y-5 rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6">
    <div className="flex items-center gap-2 border-b border-line pb-4">
      <select className="min-w-0 flex-1 truncate rounded-lg border border-line bg-white p-2" aria-label={t.builder.question} value={index} onChange={e=>select(Number(e.target.value))}>
        {results.questions.map((item,i)=><option key={item.question_id} value={i}>{i+1}. {item.label || t.common.untitledQuestion}</option>)}
      </select>
      <button className="size-9 rounded-full bg-soft text-xl disabled:opacity-30 rtl:rotate-180" aria-label={t.results.previous} disabled={!index} onClick={()=>select(index-1)}>‹</button>
      <span className="text-sm tabular-nums" dir="ltr">{index+1} / {results.questions.length}</span>
      <button className="size-9 rounded-full bg-soft text-xl disabled:opacity-30 rtl:rotate-180" aria-label={t.results.next} disabled={index+1>=results.questions.length} onClick={()=>select(index+1)}>›</button>
    </div>
    <div><h3 dir="auto" className="text-lg font-semibold wrap-anywhere">{q.label || t.common.untitledQuestion}</h3>
      <p className="text-sm text-muted">{t.results.answered(q.answered)} · {t.types[q.type]}</p></div>
    {!q.recent && <Distribution key={field.id} q={q} t={t}/>}
    <ol className="divide-y divide-line">
      {rows.map((row,i)=>{
        const value = row.answers[field.id];
        return <li className="flex gap-4 py-3 text-sm" key={row.id}>
          <span className="text-muted">{i+1}.</span>
          <div className="min-w-0 whitespace-pre-line wrap-anywhere" dir="auto">{field.type==="file_upload" && Array.isArray(value) && value.length ? <Files files={value as FileAnswer[]} t={t}/> : answerText(field,value) || t.results.noAnswer}</div>
        </li>
      })}
    </ol>
    {hasMore && <Button disabled={loading} variant="outline" onClick={async()=>{setLoading(true);try{await more()}finally{setLoading(false)}}}>{loading?t.common.loading:t.results.loadMore}</Button>}
  </section>;
}

const palette = ["#2855e7","#e65142","#f4a51c","#149672","#8956d7","#009fca","#d84b90","#63738c"];

function Distribution({q,t}:{q:QuestionSummary;t:FormsText}) {
  const [active, highlight] = useState<number|null>(null);
  const [bars, toggle] = useState(false);
  const items = q.choices;
  if (!items || !q.answered || !["multiple_choice","dropdown"].includes(q.type) ||
      items.length > palette.length || items.reduce((sum,c)=>sum+c.count,0)!==q.answered)
    return <QuestionChart q={q} t={t}/>;
  const selected = active===null ? null : items[active];
  const percent = (count:number)=>Math.round(count*1000/q.answered)/10;
  return <div>
    <div className="mb-3 flex justify-end gap-1">
      {[false,true].map(mode=><button key={String(mode)} type="button" aria-pressed={bars===mode} onClick={()=>toggle(mode)}
        className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted aria-pressed:bg-soft aria-pressed:text-accent">
        {mode ? t.results.barChart : t.results.ringChart}
      </button>)}
    </div>
    {bars ? <QuestionChart q={q} t={t}/> :
    <div className="grid items-center gap-6 pb-3 sm:grid-cols-[42%_1fr]">
      <div className="relative mx-auto size-48 sm:size-56" aria-hidden>
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" onMouseLeave={()=>highlight(null)}>
          {items.map((c,i)=>{
            const start=items.slice(0,i).reduce((sum,item)=>sum+item.count,0)*100/q.answered;
            const size=c.count*100/q.answered;
            return c.count>0 && <circle key={c.id} cx="60" cy="60" r="46" fill="none" pathLength="100"
              stroke={palette[i]} strokeWidth={active===i?26:21} strokeDasharray={String(size-Math.min(size*.05,size===100?0:.35))+" 100"} strokeDashoffset={-start}
              opacity={selected && active!==i?.42:1} className="motion-safe:transition-all" onMouseEnter={()=>highlight(i)} onClick={()=>highlight(i)}>
              <title>{c.label} · {c.count} ({percent(c.count)}%)</title></circle>
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <strong className="text-2xl tabular-nums">{selected?percent(selected.count)+"%":q.answered}</strong>
          <span className="max-w-24 truncate text-xs text-muted">{selected?selected.label:t.tabs.responses}</span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1">{items.map((c,i)=><li key={c.id}>
        <button className="flex w-full items-center gap-3 rounded-lg p-2 text-start text-sm hover:bg-soft aria-pressed:bg-soft"
          onMouseEnter={()=>highlight(i)} onMouseLeave={()=>highlight(null)} onFocus={()=>highlight(i)} onBlur={()=>highlight(null)} aria-pressed={active===i} onClick={()=>highlight(i)}>
          <span className="size-3 shrink-0 rounded-full" style={{background:palette[i]}}/>
          <span className="min-w-0 flex-1 wrap-anywhere" dir="auto">{c.label}</span>
          <strong className="tabular-nums">{c.count}</strong><span className="w-14 text-end text-muted tabular-nums">{percent(c.count)}%</span>
        </button>
      </li>)}</ul>
    </div>}
  </div>
}

function QuestionChart({ q, t }: { q: QuestionSummary; t: FormsText }) {
  if (q.choices) {
    const max = Math.max(1, ...q.choices.map((c) => c.count));
    const base = Math.max(1, q.answered);
    if (q.type === "linear_scale") return <Columns items={q.choices} max={max} base={base} />;
    return (
      <ul className="space-y-2.5">
        {q.choices.map((c) => {
          const pct = Math.round((c.count / base) * 100);
          return (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-3 text-sm sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
              <span className="truncate" dir="auto" title={c.label}>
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
