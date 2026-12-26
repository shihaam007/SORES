"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TrashIcon } from "@/components/icons";
import { listResponses, type FormDetail, type FormResponseRow, type Question } from "@/lib/forms-api";
import { useLocale } from "@/lib/locale";
import { publishPls } from "./DataExtract";
import { PlsDiagram } from "./PlsDiagram";
import {
  MAX_ITERATIONS,
  STOP_CRITERION,
  bootstrapPls,
  hasCycle,
  modelIssues,
  plsIndicators,
  prepare,
  runPls,
  type BootResult,
  type BootStat,
  type Indicator,
  type MissingMode,
  type PlsIssue,
  type PlsModel,
  type PlsResult,
  type PlsWarning,
  type Prepared,
} from "@/lib/pls";
import { PLS_TEXT, type PlsText } from "@/lib/pls-text";
import { IconButton, fieldBase } from "./parts";

const PAGE_SIZE = 200;
const MAX_RESPONSES = 10000;
const SUBSAMPLES = [100, 250, 500, 1000, 2000, 5000];
const STORE = (id: string) => `sores.pls.${id}`;

type Level = "pass" | "weak" | "fail";
interface Saved {
  model: PlsModel;
  missing: MissingMode;
  subsamples: number;
}

let uidCount = 0;
const uid = () => `c${Date.now().toString(36)}${(uidCount++).toString(36)}`;

const f3 = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(3));
const fVif = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "∞");
const fp = (p: number | null | undefined) => (p === null || p === undefined ? "—" : p < 0.001 ? "<0.001" : p.toFixed(3));

const loadingLevel = (l: number): Level => (l >= 0.7 ? "pass" : l >= 0.4 ? "weak" : "fail");
const reliabilityLevel = (v: number | null): Level | null => (v === null ? null : v > 0.95 ? "weak" : v >= 0.7 ? "pass" : v >= 0.6 ? "weak" : "fail");
const aveLevel = (v: number | null): Level | null => (v === null ? null : v >= 0.5 ? "pass" : "fail");
const vifLevel = (v: number | null): Level | null => (v === null ? null : v < 3 ? "pass" : v < 5 ? "weak" : "fail");
const htmtLevel = (v: number | null): Level | null => (v === null ? null : v < 0.85 ? "pass" : v < 0.9 ? "weak" : "fail");

/** PLS-SEM in Analyze. The responses are only downloaded once the researcher starts it. */
export function PlsSem({ form, questions }: { form: FormDetail; questions: Question[] }) {
  const { locale } = useLocale();
  const x = PLS_TEXT[locale];
  const [rows, setRows] = useState<FormResponseRow[] | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);
  const indicators = useMemo(() => plsIndicators(questions), [questions]);

  async function load() {
    setError(null);
    setLoading(0);
    try {
      const all: FormResponseRow[] = [];
      for (let page = 1; ; page++) {
        const res = await listResponses(form.id, page, PAGE_SIZE);
        all.push(...res.results);
        setLoading(all.length);
        if (!res.next) break;
        if (all.length >= MAX_RESPONSES) {
          setCapped(true);
          break;
        }
      }
      setRows(all.slice(0, MAX_RESPONSES));
    } catch {
      setError(x.loadFailed);
    } finally {
      setLoading(null);
    }
  }

  return (
    <section aria-labelledby="pls-title" className="rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="pls-title" className="font-display text-lg">
            {x.title}
          </h3>
          <p className="mt-0.5 text-sm text-muted">{x.subtitle}</p>
        </div>
        {!rows && (
          <button
            type="button"
            onClick={load}
            disabled={loading !== null || !indicators.length}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-soft hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading !== null ? x.loading(loading) : error ? x.retry : x.start}
          </button>
        )}
      </div>
      {!indicators.length && <p className="mt-3 text-sm text-muted">{x.noIndicators}</p>}
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          {error}
        </p>
      )}
      {rows && <Workspace form={form} rows={rows} capped={capped} indicators={indicators} x={x} />}
    </section>
  );
}

function suggested(indicators: Indicator[], x: PlsText): PlsModel {
  // Each single-answer grid is usually one scale: offer it as a construct.
  const groups = new Map<string, Indicator[]>();
  for (const i of indicators) if (i.kind === "grid") groups.set(i.id.split(":")[0], [...(groups.get(i.id.split(":")[0]) ?? []), i]);
  const constructs = [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((g, k) => ({ id: uid(), name: (g[0].group || x.defaultName(k + 1)).slice(0, 60), indicators: g.map((i) => i.id) }));
  while (constructs.length < 2) constructs.push({ id: uid(), name: x.defaultName(constructs.length + 1), indicators: [] });
  return { constructs, paths: [] };
}

function restore(formId: string, indicators: Indicator[], x: PlsText): Saved {
  const fallback: Saved = { model: suggested(indicators, x), missing: "listwise", subsamples: SUBSAMPLES[0] };
  try {
    const raw = window.localStorage.getItem(STORE(formId));
    if (!raw) return fallback;
    const s = JSON.parse(raw) as Partial<Saved>;
    const known = new Set(indicators.map((i) => i.id));
    const constructs = (s.model?.constructs ?? [])
      .filter((c) => c && typeof c.id === "string")
      .map((c) => ({ id: c.id, name: String(c.name ?? "").slice(0, 60), indicators: (c.indicators ?? []).filter((id) => known.has(id)) }));
    if (!constructs.length) return fallback;
    const ids = new Set(constructs.map((c) => c.id));
    const paths = (s.model?.paths ?? []).filter((p) => ids.has(p.from) && ids.has(p.to) && p.from !== p.to);
    return {
      model: { constructs, paths: hasCycle([...ids], paths) ? [] : paths },
      missing: s.missing === "mean" ? "mean" : "listwise",
      subsamples: SUBSAMPLES.includes(Number(s.subsamples)) ? Number(s.subsamples) : SUBSAMPLES[0],
    };
  } catch {
    return fallback;
  }
}

function Workspace({ form, rows, capped, indicators, x }: { form: FormDetail; rows: FormResponseRow[]; capped: boolean; indicators: Indicator[]; x: PlsText }) {
  const [saved] = useState(() => restore(form.id, indicators, x));
  const [model, setModel] = useState<PlsModel>(saved.model);
  const [missing, setMissing] = useState<MissingMode>(saved.missing);
  const [subsamples, setSubsamples] = useState(saved.subsamples);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [issues, setIssues] = useState<PlsIssue[]>([]);
  const [run, setRun] = useState<{ prep: Prepared; result: PlsResult; model: PlsModel; missing: MissingMode } | null>(null);
  const [boot, setBoot] = useState<BootResult | null>(null);
  const [booting, setBooting] = useState<number | null>(null);
  const bootToken = useRef(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE(form.id), JSON.stringify({ model, missing, subsamples } satisfies Saved));
    } catch {
      /* storage full or blocked: the mapping just isn't remembered */
    }
  }, [form.id, model, missing, subsamples]);
  useEffect(() => () => void bootToken.current++, []);

  const byId = useMemo(() => new Map(indicators.map((i) => [i.id, i])), [indicators]);
  const labelOf = (id: string) => {
    const i = byId.get(id);
    if (!i) return id;
    const label = i.label.trim() || x.untitled;
    return i.group ? `${i.group.trim() || x.untitled} — ${label}` : label;
  };
  const nameOf = (id: string) => model.constructs.find((c) => c.id === id)?.name.trim() || id;

  /** Any change to the model makes earlier results stale. */
  function change(fn: (m: PlsModel) => PlsModel) {
    setModel(fn);
    reset();
  }
  function reset() {
    bootToken.current++;
    setRun(null);
    setBoot(null);
    setBooting(null);
    setIssues([]);
    setStep(1);
  }

  function analyse() {
    const named: PlsModel = {
      ...model,
      constructs: model.constructs.map((c, i) => ({ ...c, name: c.name.trim() || x.defaultName(i + 1) })),
    };
    const prep = prepare(rows, indicators, named, missing);
    const out = runPls(prep, named);
    if (!out.ok) {
      setIssues(out.issues);
      return;
    }
    setIssues([]);
    setRun({ prep, result: out.result, model: named, missing });
    setBoot(null);
    setStep(2);
  }

  async function startBoot() {
    if (!run) return;
    const token = ++bootToken.current;
    const seed = Math.floor(Math.random() * 2 ** 31);
    setBooting(0);
    setBoot(null);
    const res = await bootstrapPls(run.prep, run.model, run.result, subsamples, seed, (d) => token === bootToken.current && setBooting(d), () => token !== bootToken.current);
    if (token !== bootToken.current) return;
    setBooting(null);
    setBoot(res);
  }

  const live = modelIssues(model);
  const warnings = run ? [...run.result.warnings, ...(boot && boot.failed ? [{ code: "bootstrap_failed", failed: boot.failed, total: boot.subsamples } as PlsWarning] : [])] : [];
  const warningText = (w: PlsWarning) => describe(w, x, labelOf, nameOf);

  return (
    <div className="mt-5 space-y-5">
      <p className="text-xs text-muted tabular-nums">
        {x.dataSummary(rows.length, indicators.length)}
        {capped && ` · ${x.capped(MAX_RESPONSES)}`}
      </p>

      <ol className="grid gap-2 sm:grid-cols-3">
        {x.steps.map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3;
          const enabled = n === 1 || !!run;
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!enabled}
                onClick={() => setStep(n)}
                aria-current={step === n ? "step" : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-start text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  step === n ? "border-accent bg-soft font-semibold text-primary" : "border-line hover:bg-soft"
                }`}
              >
                <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${step === n ? "bg-accent text-on-accent" : "bg-soft text-primary"}`}>{n}</span>
                <span className="min-w-0 truncate">{label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <Mapping
          model={model}
          change={change}
          indicators={indicators}
          labelOf={labelOf}
          missing={missing}
          setMissing={(m) => {
            setMissing(m);
            reset();
          }}
          problems={[...live, ...issues.filter((i) => !live.some((l) => l.code === i.code))]}
          onRun={analyse}
          x={x}
        />
      )}

      {/* Wide path diagram of the current run (drawing only; numbers come from run / boot). */}
      {step > 1 && run && <PlsDiagram result={run.result} boot={boot} labelOf={labelOf} />}

      {step === 2 && run && <Measurement run={run.result} boot={boot} labelOf={labelOf} warnings={warnings} warningText={warningText} x={x} onNext={() => setStep(3)} />}

      {step === 3 && run && (
        <Structural
          form={form}
          run={run}
          boot={boot}
          booting={booting}
          subsamples={subsamples}
          setSubsamples={(n) => {
            setSubsamples(n);
            bootToken.current++;
            setBooting(null);
          }}
          startBoot={startBoot}
          cancelBoot={() => {
            bootToken.current++;
            setBooting(null);
          }}
          nameOf={nameOf}
          labelOf={labelOf}
          warnings={warnings}
          warningText={warningText}
          x={x}
        />
      )}

      {step > 1 && (
        <div className="flex justify-between">
          <button type="button" onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s))} className="rounded-lg px-3 py-1.5 text-sm font-medium text-primary hover:bg-soft">
            {x.back}
          </button>
        </div>
      )}
    </div>
  );
}

function describe(w: PlsWarning, x: PlsText, labelOf: (id: string) => string, nameOf: (id: string) => string): string {
  switch (w.code) {
    case "small_sample":
      return x.warn.small_sample(w.n, w.need);
    case "missing":
      return x.warn.missing(labelOf(w.indicator), w.pct);
    case "dropped":
      return w.mode === "listwise" ? x.warn.dropped(w.dropped, w.total) : x.warn.droppedEmpty(w.dropped, w.total);
    case "imputed":
      return x.warn.imputed(w.cells);
    case "zero_variance":
      return x.warn.zero_variance(labelOf(w.indicator));
    case "single_item":
      return x.warn.single_item(w.construct);
    case "unlinked":
      return x.warn.unlinked(w.construct);
    case "negative_loading":
      return x.warn.negative_loading(labelOf(w.indicator), w.construct);
    case "indicator_vif":
      return x.warn.indicator_vif(labelOf(w.indicator), fVif(w.vif));
    case "inner_vif":
      return x.warn.inner_vif(nameOf(w.from), nameOf(w.to), fVif(w.vif));
    case "not_converged":
      return x.warn.not_converged(w.iterations);
    case "bootstrap_failed":
      return x.warn.bootstrap_failed(w.failed, w.total);
  }
}

function issueText(i: PlsIssue, x: PlsText) {
  switch (i.code) {
    case "few_constructs":
      return x.issues.few_constructs;
    case "empty_construct":
      return x.issues.empty_construct(i.construct);
    case "cycle":
      return x.issues.cycle;
    case "few_rows":
      return x.issues.few_rows(i.n, i.need);
    case "collinear":
      return x.issues.collinear;
  }
}

// ------------------------------------------------------------------ step 1: construct mapping

function Mapping({
  model,
  change,
  indicators,
  labelOf,
  missing,
  setMissing,
  problems,
  onRun,
  x,
}: {
  model: PlsModel;
  change: (fn: (m: PlsModel) => PlsModel) => void;
  indicators: Indicator[];
  labelOf: (id: string) => string;
  missing: MissingMode;
  setMissing: (m: MissingMode) => void;
  problems: PlsIssue[];
  onRun: () => void;
  x: PlsText;
}) {
  const used = new Set(model.constructs.flatMap((c) => c.indicators));
  const free = indicators.filter((i) => !used.has(i.id));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pathError, setPathError] = useState<string | null>(null);
  const name = (id: string, i?: number) => model.constructs.find((c) => c.id === id)?.name.trim() || x.defaultName((i ?? model.constructs.findIndex((c) => c.id === id)) + 1);

  function addPath() {
    if (!from || !to) return;
    if (from === to) return setPathError(x.pathSame);
    if (model.paths.some((p) => p.from === from && p.to === to)) return setPathError(x.pathDup);
    const next = [...model.paths, { from, to }];
    if (
      hasCycle(
        model.constructs.map((c) => c.id),
        next,
      )
    )
      return setPathError(x.pathCycle);
    setPathError(null);
    change((m) => ({ ...m, paths: next }));
  }

  const updateConstruct = (id: string, fn: (c: PlsModel["constructs"][number]) => PlsModel["constructs"][number]) =>
    change((m) => ({ ...m, constructs: m.constructs.map((c) => (c.id === id ? fn(c) : c)) }));

  return (
    <div className="space-y-5">
      <p className="text-xs text-muted">{x.eligibleNote}</p>

      <div>
        <h4 className="mb-2 text-sm font-semibold">{x.constructs}</h4>
        <div className="grid gap-3 lg:grid-cols-2">
          {model.constructs.map((c, ci) => (
            <div key={c.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2">
                <label className="min-w-0 flex-1">
                  <span className="sr-only">{x.constructName}</span>
                  <input
                    dir="auto"
                    value={c.name}
                    maxLength={60}
                    placeholder={x.defaultName(ci + 1)}
                    onChange={(e) => updateConstruct(c.id, (k) => ({ ...k, name: e.target.value }))}
                    className={`w-full ${fieldBase} font-medium`}
                  />
                </label>
                <span className={`shrink-0 text-xs tabular-nums ${c.indicators.length < 2 ? "text-amber-800" : "text-muted"}`}>
                  {x.indicatorsCount(c.indicators.length)}
                  {c.indicators.length < 2 && ` · ${x.needTwo}`}
                </span>
                <IconButton
                  label={x.removeConstruct(name(c.id, ci))}
                  onClick={() =>
                    change((m) => ({
                      constructs: m.constructs.filter((k) => k.id !== c.id),
                      paths: m.paths.filter((p) => p.from !== c.id && p.to !== c.id),
                    }))
                  }
                >
                  <TrashIcon className="size-4" />
                </IconButton>
              </div>
              {c.indicators.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {c.indicators.map((id) => (
                    <li key={id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-soft py-0.5 ps-2.5 pe-1 text-xs">
                      <span className="truncate" dir="auto" title={labelOf(id)}>
                        {labelOf(id)}
                      </span>
                      <button
                        type="button"
                        aria-label={x.removeIndicator(labelOf(id))}
                        onClick={() => updateConstruct(c.id, (k) => ({ ...k, indicators: k.indicators.filter((i) => i !== id) }))}
                        className="grid size-5 shrink-0 place-items-center rounded-full text-muted hover:bg-white hover:text-primary"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <label className="mt-2 block">
                <span className="sr-only">{x.addIndicator}</span>
                <select
                  value=""
                  disabled={!free.length}
                  onChange={(e) => e.target.value && updateConstruct(c.id, (k) => ({ ...k, indicators: [...k.indicators, e.target.value] }))}
                  className={`w-full ${fieldBase} text-sm`}
                >
                  <option value="">{free.length ? x.addIndicator : x.noneLeft}</option>
                  {free.map((i) => (
                    <option key={i.id} value={i.id}>
                      {labelOf(i.id)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => change((m) => ({ ...m, constructs: [...m.constructs, { id: uid(), name: x.defaultName(m.constructs.length + 1), indicators: [] }] }))}
          className="mt-3 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-soft"
        >
          + {x.addConstruct}
        </button>
      </div>

      <div>
        <h4 className="text-sm font-semibold">{x.paths}</h4>
        <p className="mb-2 text-xs text-muted">{x.pathsHint}</p>
        {model.paths.length ? (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {model.paths.map((p) => (
              <li key={`${p.from}>${p.to}`} className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 ps-2.5 pe-1 text-xs">
                <span dir="auto">
                  {name(p.from)} → {name(p.to)}
                </span>
                <button
                  type="button"
                  aria-label={x.removePath(name(p.from), name(p.to))}
                  onClick={() => change((m) => ({ ...m, paths: m.paths.filter((q) => !(q.from === p.from && q.to === p.to)) }))}
                  className="grid size-5 place-items-center rounded-full text-muted hover:bg-soft hover:text-primary"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-2 text-xs text-muted">{x.noPaths}</p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          {(
            [
              [x.from, from, setFrom],
              [x.to, to, setTo],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label} className="min-w-40 flex-1 sm:flex-none">
              <span className="mb-1 block text-xs text-muted">{label}</span>
              <select
                value={value}
                onChange={(e) => {
                  set(e.target.value);
                  setPathError(null);
                }}
                className={`w-full ${fieldBase} text-sm`}
              >
                <option value="">—</option>
                {model.constructs.map((c, i) => (
                  <option key={c.id} value={c.id}>
                    {name(c.id, i)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button type="button" onClick={addPath} disabled={!from || !to} className="rounded-lg border border-line px-3 py-2 text-sm font-medium hover:bg-soft disabled:opacity-50">
            {x.addPath}
          </button>
        </div>
        {pathError && <p className="mt-1.5 text-xs text-red-700">{pathError}</p>}
      </div>

      <fieldset className="rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-semibold">{x.missing}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["listwise", "mean"] as const).map((m) => (
            <label key={m} className={`flex cursor-pointer gap-2 rounded-lg border p-2.5 text-sm ${missing === m ? "border-accent bg-soft" : "border-line"}`}>
              <input type="radio" name="pls-missing" checked={missing === m} onChange={() => setMissing(m)} className="mt-0.5 accent-[var(--color-accent)]" />
              <span>
                <span className="block font-medium">{x[m]}</span>
                <span className="block text-xs text-muted">{m === "listwise" ? x.listwiseHint : x.meanHint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {problems.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          {problems.map((p, i) => (
            <li key={i}>{issueText(p, x)}</li>
          ))}
        </ul>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRun}
          disabled={modelIssues(model).length > 0}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-soft hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {x.run}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ shared pieces

function Badge({ level, x }: { level: Level | null; x: PlsText }) {
  if (!level) return <span className="text-muted">—</span>;
  const style = { pass: "bg-emerald-50 text-emerald-800 ring-emerald-200", weak: "bg-amber-50 text-amber-900 ring-amber-200", fail: "bg-red-50 text-red-800 ring-red-200" }[level];
  const mark = { pass: "✓", weak: "!", fail: "✕" }[level];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${style}`}>
      <span aria-hidden>{mark}</span>
      {x.levels[level]}
    </span>
  );
}

function Kpi({ label, value, level, note, x }: { label: string; value: string; level?: Level | null; note?: string; x: PlsText }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-white p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 truncate font-display text-2xl leading-tight tabular-nums" dir="auto" title={value}>
        {value}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {level !== undefined && <Badge level={level} x={x} />}
        {note && <span className="truncate">{note}</span>}
      </div>
    </div>
  );
}

function Section({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group rounded-lg border border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold">
        {title}
        <span aria-hidden className="text-muted transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="border-t border-line px-4 py-3">
        {hint && <p className="mb-2 text-xs text-muted">{hint}</p>}
        <div className="overflow-x-auto">{children}</div>
      </div>
    </details>
  );
}

const th = "border-b border-line px-2 py-1.5 text-start text-xs font-semibold text-muted";
const td = "border-b border-line/60 px-2 py-1.5 tabular-nums";

function Guardrails({ warnings, warningText, x }: { warnings: PlsWarning[]; warningText: (w: PlsWarning) => string; x: PlsText }) {
  if (!warnings.length) return <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm text-emerald-900">✓ {x.noWarnings}</p>;
  return (
    <details open className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950">
      <summary className="cursor-pointer font-semibold">⚠ {x.guardrails(warnings.length)}</summary>
      <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-[13px]">
        {warnings.map((w, i) => (
          <li key={i} dir="auto">
            {warningText(w)}
          </li>
        ))}
      </ul>
    </details>
  );
}

// ------------------------------------------------------------------ step 2: measurement model

function Measurement({
  run,
  boot,
  labelOf,
  warnings,
  warningText,
  x,
  onNext,
}: {
  run: PlsResult;
  boot: BootResult | null;
  labelOf: (id: string) => string;
  warnings: PlsWarning[];
  warningText: (w: PlsWarning) => string;
  x: PlsText;
  onNext: () => void;
}) {
  const all = run.constructs.flatMap((c) => c.indicators);
  const goodLoadings = all.filter((i) => i.loading >= 0.7).length;
  const multi = run.constructs.filter((c) => c.cr !== null);
  const reliable = multi.filter((c) => (c.alpha ?? 0) >= 0.7 && (c.cr ?? 0) >= 0.7).length;
  const convergent = multi.filter((c) => (c.ave ?? 0) >= 0.5).length;
  const htmtMax = Math.max(0, ...run.htmt.flat().filter((v): v is number => v !== null));
  const discriminant = run.fornellLarcker !== false && htmtMax < 0.85;
  const ratio = (a: number, b: number): Level => (b && a === b ? "pass" : a / Math.max(1, b) >= 0.5 ? "weak" : "fail");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={x.kpi.loadings} value={x.of(goodLoadings, all.length)} level={ratio(goodLoadings, all.length)} x={x} />
        <Kpi label={x.kpi.consistency} value={multi.length ? x.of(reliable, multi.length) : "—"} level={multi.length ? ratio(reliable, multi.length) : null} x={x} />
        <Kpi label={x.kpi.convergent} value={multi.length ? x.of(convergent, multi.length) : "—"} level={multi.length ? ratio(convergent, multi.length) : null} x={x} />
        <Kpi
          label={x.kpi.discriminant}
          value={discriminant ? x.kpi.met : x.kpi.notMet}
          level={discriminant ? "pass" : "fail"}
          note={`HTMT max ${f3(htmtMax)}`}
          x={x}
        />
      </div>
      <p className="text-xs text-muted">
        {x.converged(run.iterations)} {x.thresholds}
      </p>
      <Guardrails warnings={warnings} warningText={warningText} x={x} />

      <Section title={x.reliability} open>
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr>
              <th className={th}>{x.col.construct}</th>
              <th className={th}>{x.col.alpha}</th>
              <th className={th}>{x.col.cr}</th>
              <th className={th}>{x.col.ave}</th>
            </tr>
          </thead>
          <tbody>
            {run.constructs.map((c) => (
              <tr key={c.id}>
                <td className={`${td} font-medium`} dir="auto">
                  {c.name}
                </td>
                {[
                  [c.alpha, reliabilityLevel(c.alpha)],
                  [c.cr, reliabilityLevel(c.cr)],
                  [c.ave, aveLevel(c.ave)],
                ].map(([v, level], i) => (
                  <td key={i} className={td}>
                    <span className="inline-flex items-center gap-2">
                      {f3(v as number | null)} <Badge level={level as Level | null} x={x} />
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title={x.outerLoadings}>
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr>
              <th className={th}>{x.col.construct}</th>
              <th className={th}>{x.col.indicator}</th>
              <th className={th}>{x.col.loading}</th>
              {boot && <th className={th}>{x.col.t}</th>}
              {boot && <th className={th}>{x.col.p}</th>}
              <th className={th}>{x.col.weight}</th>
              <th className={th}>{x.col.vif}</th>
            </tr>
          </thead>
          <tbody>
            {run.constructs.flatMap((c, j) =>
              c.indicators.map((ind, i) => {
                const b = boot?.loadings[j]?.[i];
                return (
                  <tr key={ind.id}>
                    <td className={`${td} text-muted`} dir="auto">
                      {i === 0 ? c.name : ""}
                    </td>
                    <td className={`${td} max-w-64 truncate`} dir="auto" title={labelOf(ind.id)}>
                      {labelOf(ind.id)}
                    </td>
                    <td className={td}>
                      <span className="inline-flex items-center gap-2">
                        {f3(ind.loading)} <Badge level={loadingLevel(ind.loading)} x={x} />
                      </span>
                    </td>
                    {boot && <td className={td}>{f3(b?.t)}</td>}
                    {boot && <td className={td}>{fp(b?.p)}</td>}
                    <td className={td}>{f3(ind.weight)}</td>
                    <td className={td}>
                      <span className="inline-flex items-center gap-2">
                        {ind.vif !== null && !Number.isFinite(ind.vif) ? "∞" : f3(ind.vif)} {ind.vif !== null && <Badge level={vifLevel(ind.vif)} x={x} />}
                      </span>
                    </td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </Section>

      <Section title={x.fornell} hint={x.fornellHint}>
        <Matrix
          names={run.constructs.map((c) => c.name)}
          cell={(i, j) => {
            if (i === j) return { text: f3(run.constructs[i].ave === null ? null : Math.sqrt(run.constructs[i].ave!)), strong: true };
            if (j > i) return { text: "" };
            const ave = (k: number) => run.constructs[k].ave;
            const r = run.lvCorr[i][j];
            const bad = ave(i) !== null && ave(j) !== null && (Math.abs(r) >= Math.sqrt(ave(i)!) || Math.abs(r) >= Math.sqrt(ave(j)!));
            return { text: f3(r), bad };
          }}
        />
      </Section>

      <Section title={x.htmt} hint={x.htmtHint}>
        <Matrix
          names={run.constructs.map((c) => c.name)}
          cell={(i, j) => {
            if (j >= i) return { text: "" };
            const v = run.htmt[i][j];
            return { text: f3(v), bad: htmtLevel(v) === "fail", warn: htmtLevel(v) === "weak" };
          }}
        />
      </Section>

      <div className="flex justify-end">
        <button type="button" onClick={onNext} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-soft hover:brightness-110">
          {x.next}
        </button>
      </div>
    </div>
  );
}

function Matrix({ names, cell }: { names: string[]; cell: (i: number, j: number) => { text: string; strong?: boolean; bad?: boolean; warn?: boolean } }) {
  return (
    <table className="text-sm">
      <thead>
        <tr>
          <th className={th} />
          {names.map((n, j) => (
            <th key={j} className={`${th} max-w-32 truncate`} dir="auto" title={n}>
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {names.map((n, i) => (
          <tr key={i}>
            <th className={`${th} max-w-40 truncate`} dir="auto" title={n}>
              {n}
            </th>
            {names.map((_, j) => {
              const c = cell(i, j);
              return (
                <td key={j} className={`${td} ${c.strong ? "font-semibold" : ""} ${c.bad ? "bg-red-50 text-red-800" : c.warn ? "bg-amber-50 text-amber-900" : ""}`}>
                  {c.text}
                  {c.bad && <span className="sr-only"> ✕</span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ step 3: structural model and export

function Structural({
  form,
  run,
  boot,
  booting,
  subsamples,
  setSubsamples,
  startBoot,
  cancelBoot,
  nameOf,
  labelOf,
  warnings,
  warningText,
  x,
}: {
  form: FormDetail;
  run: { prep: Prepared; result: PlsResult; model: PlsModel; missing: MissingMode };
  boot: BootResult | null;
  booting: number | null;
  subsamples: number;
  setSubsamples: (n: number) => void;
  startBoot: () => void;
  cancelBoot: () => void;
  nameOf: (id: string) => string;
  labelOf: (id: string) => string;
  warnings: PlsWarning[];
  warningText: (w: PlsWarning) => string;
  x: PlsText;
}) {
  const { result } = run;
  const endogenous = result.constructs.filter((c) => c.r2 !== null);
  const top = [...endogenous].sort((a, b) => (b.r2 ?? 0) - (a.r2 ?? 0))[0];
  const sig = boot ? boot.paths.filter((b) => b?.p !== null && b?.p !== undefined && b.p < 0.05).length : null;
  const cname = (id: string) => result.constructs.find((c) => c.id === id)?.name ?? nameOf(id);
  const r2Level = (r: number) => (r >= 0.75 ? x.r2Levels.substantial : r >= 0.5 ? x.r2Levels.moderate : r >= 0.25 ? x.r2Levels.weak : x.r2Levels.veryWeak);

  // Lets Data Extract (Responses tab) download constructs + paths of the latest run, built only on click.
  useEffect(() => {
    publishPls(form.id, () => {
      const r = buildReport(form, run, boot, warnings.map((w) => describe(w, PLS_TEXT.en, labelOf, cname)), labelOf);
      return { report: r.report, generated_at: r.generated_at, form: r.form, sample: r.sample, constructs: r.constructs, paths: r.paths };
    });
  });

  function download(kind: "csv" | "json") {
    const report = buildReport(form, run, boot, warnings.map((w) => describe(w, PLS_TEXT.en, labelOf, cname)), labelOf);
    const base = (form.title || "form").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "form";
    const text = kind === "json" ? JSON.stringify(report, null, 2) : "\ufeff" + toCsv(report);
    const blob = new Blob([text], { type: kind === "json" ? "application/json" : "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}-pls-sem.${kind}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={x.kpi.r2} value={top ? f3(top.r2) : "—"} note={top ? top.name : x.noEndogenous} x={x} />
        <Kpi label={x.kpi.sig} value={sig === null ? "—" : x.of(sig, result.paths.length)} note={sig === null ? x.bootNeeded : undefined} x={x} />
        <Kpi label={x.kpi.n} value={String(result.n)} note={x.sampleNote(result.n, run.prep.total, x[run.missing])} x={x} />
        <Kpi label={x.kpi.subsamples} value={boot ? String(boot.subsamples) : "—"} note={boot ? x.seed(boot.seed) : undefined} x={x} />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
        <label>
          <span className="mb-1 block text-xs font-semibold">{x.subsamples}</span>
          <select value={subsamples} onChange={(e) => setSubsamples(Number(e.target.value))} disabled={booting !== null} className={`${fieldBase} text-sm`}>
            {SUBSAMPLES.map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString()}
              </option>
            ))}
          </select>
        </label>
        {booting === null ? (
          <button type="button" onClick={startBoot} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-soft hover:brightness-110">
            {x.runBoot}
          </button>
        ) : (
          <div className="flex min-w-48 flex-1 items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuemin={0} aria-valuemax={subsamples} aria-valuenow={booting}>
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(100 * booting) / subsamples}%` }} />
            </div>
            <span className="text-xs tabular-nums text-muted">{x.booting(booting, subsamples)}</span>
            <button type="button" onClick={cancelBoot} className="rounded-lg px-2.5 py-1 text-sm font-medium text-primary hover:bg-soft">
              {x.cancel}
            </button>
          </div>
        )}
        <p className="basis-full text-xs text-muted">{x.bootHint}</p>
      </div>

      <Guardrails warnings={warnings} warningText={warningText} x={x} />

      <Section title={x.pathTable} open>
        {result.paths.length ? (
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr>
                <th className={th}>{x.col.path}</th>
                <th className={th}>{x.col.beta}</th>
                <th className={th}>{x.col.t}</th>
                <th className={th}>{x.col.p}</th>
                <th className={th}>{x.col.ci}</th>
                <th className={th}>{x.col.f2}</th>
                <th className={th}>{x.col.vif}</th>
                <th className={th}>{x.col.verdict}</th>
              </tr>
            </thead>
            <tbody>
              {result.paths.map((p, k) => {
                const b = boot?.paths[k];
                const significant = b?.p !== null && b?.p !== undefined ? b.p < 0.05 : null;
                return (
                  <tr key={`${p.from}>${p.to}`}>
                    <td className={`${td} font-medium`} dir="auto">
                      {cname(p.from)} → {cname(p.to)}
                    </td>
                    <td className={td}>{f3(p.beta)}</td>
                    <td className={td}>{f3(b?.t)}</td>
                    <td className={td}>{fp(b?.p)}</td>
                    <td className={`${td} whitespace-nowrap`}>{b ? `[${f3(b.lo)}, ${f3(b.hi)}]` : "—"}</td>
                    <td className={td}>{f3(p.f2)}</td>
                    <td className={td}>{f3(p.vif)}</td>
                    <td className={td}>
                      {significant === null ? (
                        <span className="text-xs text-muted">—</span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
                            significant ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-soft text-muted ring-line"
                          }`}
                        >
                          <span aria-hidden>{significant ? "✓" : "–"}</span>
                          {significant ? x.significant : x.notSignificant}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted">{x.noEndogenous}</p>
        )}
      </Section>

      <Section title={x.r2Table} hint={x.r2Hint}>
        {endogenous.length ? (
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr>
                <th className={th}>{x.col.construct}</th>
                <th className={th}>{x.col.r2}</th>
                <th className={th}>{x.col.r2adj}</th>
                <th className={th}>{x.col.verdict}</th>
              </tr>
            </thead>
            <tbody>
              {endogenous.map((c) => (
                <tr key={c.id}>
                  <td className={`${td} font-medium`} dir="auto">
                    {c.name}
                  </td>
                  <td className={td}>{f3(c.r2)}</td>
                  <td className={td}>{f3(c.r2adj)}</td>
                  <td className={`${td} text-xs`}>{r2Level(c.r2 ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted">{x.noEndogenous}</p>
        )}
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="me-auto text-sm font-semibold">{x.exportTitle}</span>
        <button type="button" onClick={() => download("csv")} className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-soft">
          {x.csv}
        </button>
        <button type="button" onClick={() => download("json")} className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-soft">
          {x.json}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ export

const round = (v: number | null | undefined, d = 4) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const bootOut = (b: BootStat | null | undefined) =>
  b ? { mean: round(b.mean), sd: round(b.sd), t: round(b.t, 3), p: round(b.p), ci_2_5: round(b.lo), ci_97_5: round(b.hi) } : null;

function buildReport(
  form: FormDetail,
  run: { prep: Prepared; result: PlsResult; model: PlsModel; missing: MissingMode },
  boot: BootResult | null,
  warnings: string[],
  labelOf: (id: string) => string,
) {
  const r = run.result;
  const name = (id: string) => r.constructs.find((c) => c.id === id)?.name ?? id;
  return {
    report: "PLS-SEM",
    generated_at: new Date().toISOString(),
    form: { id: form.id, title: form.title },
    sample: { responses: run.prep.total, used: r.n, left_out: run.prep.dropped, imputed_cells: run.prep.imputed, missing_values: run.missing === "listwise" ? "listwise deletion" : "mean replacement" },
    algorithm: {
      weighting_scheme: "path",
      outer_mode: "A (reflective)",
      data: "standardized",
      max_iterations: MAX_ITERATIONS,
      stop_criterion: STOP_CRITERION,
      iterations: r.iterations,
      converged: r.converged,
    },
    bootstrapping: boot ? { subsamples: boot.subsamples, seed: boot.seed, failed: boot.failed, test: "two-tailed, t distribution", ci: "95% percentile" } : null,
    constructs: r.constructs.map((c, j) => ({
      name: c.name,
      cronbach_alpha: round(c.alpha),
      composite_reliability_rho_c: round(c.cr),
      ave: round(c.ave),
      r2: round(c.r2),
      r2_adjusted: round(c.r2adj),
      indicators: c.indicators.map((i, k) => ({ indicator: labelOf(i.id), loading: round(i.loading), outer_weight: round(i.weight), vif: round(i.vif, 3), bootstrap: bootOut(boot?.loadings[j]?.[k]) })),
    })),
    fornell_larcker: {
      constructs: r.constructs.map((c) => c.name),
      matrix: r.lvCorr.map((row, i) => row.map((v, j) => (i === j ? round(r.constructs[i].ave === null ? null : Math.sqrt(r.constructs[i].ave!)) : round(v)))),
      criterion_met: r.fornellLarcker,
    },
    htmt: { constructs: r.constructs.map((c) => c.name), matrix: r.htmt.map((row) => row.map((v) => round(v))) },
    paths: r.paths.map((p, k) => ({ from: name(p.from), to: name(p.to), beta: round(p.beta), f2: round(p.f2), vif: round(p.vif, 3), bootstrap: bootOut(boot?.paths[k]) })),
    warnings,
  };
}

type Report = ReturnType<typeof buildReport>;

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // A label that starts like a formula must not run as one in a spreadsheet.
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(r: Report): string {
  const out: unknown[][] = [];
  out.push(["PLS-SEM report", r.form.title], ["Generated", r.generated_at]);
  out.push(["Sample used", r.sample.used, "of", r.sample.responses, r.sample.missing_values]);
  out.push(["Algorithm", "path weighting", "Mode A", `iterations ${r.algorithm.iterations}`, r.algorithm.converged ? "converged" : "not converged"]);
  if (r.bootstrapping) out.push(["Bootstrapping", `${r.bootstrapping.subsamples} subsamples`, `seed ${r.bootstrapping.seed}`, `failed ${r.bootstrapping.failed}`]);
  out.push([], ["Outer loadings"], ["Construct", "Indicator", "Loading", "Outer weight", "VIF", "t", "p"]);
  for (const c of r.constructs) for (const i of c.indicators) out.push([c.name, i.indicator, i.loading, i.outer_weight, i.vif, i.bootstrap?.t, i.bootstrap?.p]);
  out.push([], ["Construct reliability and validity"], ["Construct", "Cronbach's alpha", "Composite reliability (rho_c)", "AVE", "R2", "Adjusted R2"]);
  for (const c of r.constructs) out.push([c.name, c.cronbach_alpha, c.composite_reliability_rho_c, c.ave, c.r2, c.r2_adjusted]);
  out.push([], ["Fornell-Larcker criterion (diagonal: sqrt AVE)"], ["", ...r.fornell_larcker.constructs]);
  r.fornell_larcker.matrix.forEach((row, i) => out.push([r.fornell_larcker.constructs[i], ...row.map((v, j) => (j <= i ? v : ""))]));
  out.push([], ["HTMT"], ["", ...r.htmt.constructs]);
  r.htmt.matrix.forEach((row, i) => out.push([r.htmt.constructs[i], ...row.map((v, j) => (j < i ? v : ""))]));
  out.push([], ["Path coefficients"], ["From", "To", "Beta", "Mean", "SD", "t", "p", "CI 2.5%", "CI 97.5%", "f2", "VIF"]);
  for (const p of r.paths) out.push([p.from, p.to, p.beta, p.bootstrap?.mean, p.bootstrap?.sd, p.bootstrap?.t, p.bootstrap?.p, p.bootstrap?.ci_2_5, p.bootstrap?.ci_97_5, p.f2, p.vif]);
  out.push([], ["Warnings"]);
  for (const w of r.warnings) out.push([w]);
  return out.map((row) => row.map(cell).join(",")).join("\r\n");
}
