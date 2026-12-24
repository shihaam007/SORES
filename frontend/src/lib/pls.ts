/**
 * PLS-SEM (partial least squares path modelling) on a form's own responses, in the browser.
 *
 * The algorithm is the one SmartPLS runs by default: reflective (Mode A) outer model, path
 * weighting scheme, standardized indicators, stop criterion 1e-7, at most 300 iterations.
 * Bootstrapping draws subsamples with replacement (seeded, so a run can be repeated) and
 * gives standard errors, t values, two-tailed p values (t distribution, subsamples − 1 df)
 * and 95% percentile confidence intervals.
 */

import type { FormResponseRow, Question } from "./forms-api";

// ------------------------------------------------------------------ indicators from questions

export type IndicatorKind = "scale" | "choice" | "grid" | "number";

export interface Indicator {
  /** The question id, or "questionId:rowId" for a grid row. */
  id: string;
  label: string;
  /** Grid rows: the grid question's label. */
  group?: string;
  kind: IndicatorKind;
  /** The numeric code of one response's answer, or null when it is missing. */
  code: (row: FormResponseRow) => number | null;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * The questions that can measure a construct: linear scales, single-answer choice questions
 * (coded 1, 2, 3 … in the order the choices are listed, as Likert items are), every row of a
 * single-answer grid, and short answers that only accept numbers.
 */
export function plsIndicators(questions: Question[]): Indicator[] {
  const out: Indicator[] = [];
  for (const q of questions) {
    if (q.type === "linear_scale") {
      out.push({ id: q.id, label: q.label, kind: "scale", code: (r) => toNumber(r.answers[q.id]) });
    } else if (q.type === "multiple_choice" || q.type === "dropdown") {
      const choices = q.options.choices ?? [];
      if (choices.length < 2) continue;
      const codes = new Map(choices.map((c, i) => [c.id, i + 1]));
      out.push({
        id: q.id,
        label: q.label,
        kind: "choice",
        code: (r) => {
          const v = r.answers[q.id];
          return typeof v === "string" ? (codes.get(v) ?? null) : null;
        },
      });
    } else if (q.type === "grid" && !q.options.multiple) {
      const columns = q.options.columns ?? [];
      if (columns.length < 2) continue;
      const codes = new Map(columns.map((c, i) => [c.id, i + 1]));
      for (const row of q.options.rows ?? []) {
        out.push({
          id: `${q.id}:${row.id}`,
          label: row.label,
          group: q.label,
          kind: "grid",
          code: (r) => {
            const v = r.answers[q.id];
            if (!v || typeof v !== "object" || Array.isArray(v)) return null;
            const c = (v as Record<string, unknown>)[row.id];
            return typeof c === "string" ? (codes.get(c) ?? null) : null;
          },
        });
      }
    } else if (q.type === "short_text" && q.validation?.kind === "number") {
      out.push({ id: q.id, label: q.label, kind: "number", code: (r) => toNumber(r.answers[q.id]) });
    }
  }
  return out;
}

// ------------------------------------------------------------------ the model

export type MissingMode = "listwise" | "mean";

export interface PlsConstruct {
  id: string;
  name: string;
  /** Indicator ids. */
  indicators: string[];
}
export interface PlsPath {
  from: string;
  to: string;
}
export interface PlsModel {
  constructs: PlsConstruct[];
  paths: PlsPath[];
}

/** Problems that stop the analysis. */
export type PlsIssue =
  | { code: "few_constructs" }
  | { code: "empty_construct"; construct: string }
  | { code: "cycle" }
  | { code: "few_rows"; n: number; need: number }
  | { code: "collinear" };

/** Things the reader must know about the result. */
export type PlsWarning =
  | { code: "small_sample"; n: number; need: number }
  | { code: "missing"; indicator: string; pct: number }
  | { code: "dropped"; dropped: number; total: number; mode: MissingMode }
  | { code: "imputed"; cells: number }
  | { code: "zero_variance"; indicator: string }
  | { code: "single_item"; construct: string }
  | { code: "unlinked"; construct: string }
  | { code: "negative_loading"; indicator: string; construct: string }
  | { code: "indicator_vif"; indicator: string; vif: number }
  | { code: "inner_vif"; from: string; to: string; vif: number }
  | { code: "not_converged"; iterations: number }
  | { code: "bootstrap_failed"; failed: number; total: number };

export const MAX_ITERATIONS = 300;
export const STOP_CRITERION = 1e-7;

/** True when the paths go round in a circle (PLS-SEM needs a recursive model). */
export function hasCycle(ids: string[], paths: PlsPath[]): boolean {
  const next = new Map(ids.map((id) => [id, [] as string[]]));
  for (const p of paths) next.get(p.from)?.push(p.to);
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const n of next.get(id) ?? []) if (visit(n)) return true;
    state.set(id, 2);
    return false;
  };
  return ids.some((id) => visit(id));
}

/** Problems with the mapping itself, before any data is read. */
export function modelIssues(model: PlsModel): PlsIssue[] {
  const issues: PlsIssue[] = [];
  if (model.constructs.length < 2) issues.push({ code: "few_constructs" });
  for (const c of model.constructs) if (!c.indicators.length) issues.push({ code: "empty_construct", construct: c.name });
  if (
    hasCycle(
      model.constructs.map((c) => c.id),
      model.paths,
    )
  )
    issues.push({ code: "cycle" });
  return issues;
}

// ------------------------------------------------------------------ data preparation

export interface Prepared {
  /** Indicator ids kept (indicators without variance are left out). */
  columns: string[];
  /** One complete row of codes per respondent used, in column order. */
  rows: number[][];
  /** Responses read. */
  total: number;
  /** Responses left out (listwise: any missing answer; mean: no answer at all). */
  dropped: number;
  /** Mean replacement: cells filled in with the indicator's mean. */
  imputed: number;
  warnings: PlsWarning[];
}

const MISSING_WARN = 0.1;

export function prepare(responses: FormResponseRow[], indicators: Indicator[], model: PlsModel, mode: MissingMode): Prepared {
  const byId = new Map(indicators.map((i) => [i.id, i]));
  const used = model.constructs.flatMap((c) => c.indicators).filter((id) => byId.has(id));
  const raw = responses.map((r) => used.map((id) => byId.get(id)!.code(r)));
  const warnings: PlsWarning[] = [];

  used.forEach((id, c) => {
    const miss = raw.reduce((n, row) => n + (row[c] === null ? 1 : 0), 0);
    if (raw.length && miss / raw.length > MISSING_WARN) warnings.push({ code: "missing", indicator: id, pct: Math.round((100 * miss) / raw.length) });
  });

  let rows: number[][];
  let imputed = 0;
  if (mode === "listwise") {
    rows = raw.filter((row) => row.every((v) => v !== null)) as number[][];
  } else {
    const kept = raw.filter((row) => row.some((v) => v !== null));
    const means = used.map((_, c) => {
      const vals = kept.map((row) => row[c]).filter((v): v is number => v !== null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    });
    rows = kept.map((row) =>
      row.map((v, c) => {
        if (v !== null) return v;
        imputed++;
        return means[c];
      }),
    );
    if (imputed) warnings.push({ code: "imputed", cells: imputed });
  }
  const dropped = raw.length - rows.length;
  if (dropped) warnings.push({ code: "dropped", dropped, total: raw.length, mode });

  // Indicators that do not vary cannot be standardized: leave them out.
  const keep: number[] = [];
  used.forEach((id, c) => {
    if (sdOf(rows.map((r) => r[c])) > 1e-12) keep.push(c);
    else warnings.push({ code: "zero_variance", indicator: id });
  });
  return {
    columns: keep.map((c) => used[c]),
    rows: rows.map((r) => keep.map((c) => r[c])),
    total: raw.length,
    dropped,
    imputed,
    warnings,
  };
}

// ------------------------------------------------------------------ linear algebra

type Vec = Float64Array;

function sdOf(xs: ArrayLike<number>): number {
  const n = xs.length;
  if (n < 2) return 0;
  let m = 0;
  for (let i = 0; i < n; i++) m += xs[i];
  m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (xs[i] - m) ** 2;
  return Math.sqrt(s / (n - 1));
}

/** Centre and scale to unit (sample) variance in place; false when the vector does not vary. */
function standardize(x: Vec): boolean {
  const n = x.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += x[i];
  m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (x[i] - m) ** 2;
  const sd = Math.sqrt(s / (n - 1));
  if (!(sd > 1e-12)) return false;
  for (let i = 0; i < n; i++) x[i] = (x[i] - m) / sd;
  return true;
}

/** Correlation of two standardized vectors. */
function corr(a: Vec, b: Vec): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s / (a.length - 1);
}

function combine(vs: Vec[], coefs: number[], n: number): Vec {
  const out = new Float64Array(n);
  vs.forEach((v, k) => {
    const c = coefs[k];
    for (let i = 0; i < n; i++) out[i] += c * v[i];
  });
  return out;
}

/** Solve A x = b (Gaussian elimination, partial pivoting); null when A is singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-10) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Diagonal of the inverse of a correlation matrix: the variance inflation factors (Infinity: perfectly collinear). */
function vifs(R: number[][]): (number | null)[] {
  const n = R.length;
  if (n < 2) return R.map(() => null);
  return R.map((_, i) => {
    const e = R.map((__, k) => (k === i ? 1 : 0));
    const x = solve(R, e);
    return x ? x[i] : Infinity;
  });
}

const corrMatrix = (vs: Vec[]) => vs.map((a) => vs.map((b) => corr(a, b)));

/** Standardized regression of y on xs: coefficients and R². */
function ols(y: Vec, xs: Vec[]): { beta: number[]; r2: number } | null {
  if (!xs.length) return { beta: [], r2: 0 };
  const r = xs.map((x) => corr(x, y));
  const beta = solve(corrMatrix(xs), r);
  if (!beta) return null;
  return { beta, r2: beta.reduce((s, b, k) => s + b * r[k], 0) };
}

// ------------------------------------------------------------------ the PLS algorithm

interface Spec {
  /** Column indices per construct. */
  blocks: number[][];
  /** Predecessor construct indices per construct (i → j). */
  pred: number[][];
  succ: number[][];
}

function buildSpec(prep: Prepared, model: PlsModel): Spec {
  const col = new Map(prep.columns.map((id, i) => [id, i]));
  const index = new Map(model.constructs.map((c, i) => [c.id, i]));
  const blocks = model.constructs.map((c) => c.indicators.map((id) => col.get(id)).filter((i): i is number => i !== undefined));
  const pred = model.constructs.map(() => [] as number[]);
  const succ = model.constructs.map(() => [] as number[]);
  for (const p of model.paths) {
    const f = index.get(p.from);
    const t = index.get(p.to);
    if (f === undefined || t === undefined || f === t || pred[t].includes(f)) continue;
    pred[t].push(f);
    succ[f].push(t);
  }
  return { blocks, pred, succ };
}

function columnsOf(rows: number[][], width: number, pick?: Int32Array): Vec[] | null {
  const n = pick ? pick.length : rows.length;
  const cols: Vec[] = [];
  for (let c = 0; c < width; c++) {
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) v[i] = rows[pick ? pick[i] : i][c];
    if (!standardize(v)) return null;
    cols.push(v);
  }
  return cols;
}

interface Fit {
  w: number[][];
  Y: Vec[];
  iterations: number;
  converged: boolean;
}

/** Scale each block's weights so its score has unit variance; the scores themselves. */
function scores(cols: Vec[], spec: Spec, w: number[][], n: number): { w: number[][]; Y: Vec[] } | null {
  const Y: Vec[] = [];
  const out: number[][] = [];
  for (let j = 0; j < spec.blocks.length; j++) {
    const s = combine(
      spec.blocks[j].map((c) => cols[c]),
      w[j],
      n,
    );
    const sd = sdOf(s);
    if (!(sd > 1e-12)) return null;
    let m = 0;
    for (let i = 0; i < n; i++) m += s[i];
    m /= n;
    for (let i = 0; i < n; i++) s[i] = (s[i] - m) / sd;
    Y.push(s);
    out.push(w[j].map((x) => x / sd));
  }
  return { w: out, Y };
}

/** The iterative PLS algorithm. ref: weights to align signs with (bootstrapping). */
function fit(cols: Vec[], spec: Spec, n: number, ref?: number[][]): Fit | null {
  let cur = scores(
    cols,
    spec,
    spec.blocks.map((b) => b.map(() => 1)),
    n,
  );
  if (!cur) return null;
  let iterations = 0;
  let converged = false;
  while (iterations < MAX_ITERATIONS) {
    iterations++;
    const { Y } = cur;
    // Inner proxies (path weighting scheme).
    const Z: Vec[] = [];
    for (let j = 0; j < spec.blocks.length; j++) {
      const e = new Map<number, number>();
      if (spec.pred[j].length) {
        const reg = ols(
          Y[j],
          spec.pred[j].map((i) => Y[i]),
        );
        if (!reg) return null;
        spec.pred[j].forEach((i, k) => e.set(i, reg.beta[k]));
      }
      for (const i of spec.succ[j]) e.set(i, (e.get(i) ?? 0) + corr(Y[j], Y[i]));
      let z: Vec | null = null;
      if (e.size) {
        z = combine(
          [...e.keys()].map((i) => Y[i]),
          [...e.values()],
          n,
        );
        if (!standardize(z)) z = null;
      }
      Z.push(z ?? Float64Array.from(Y[j]));
    }
    // Outer weights, Mode A.
    const next = scores(
      cols,
      spec,
      spec.blocks.map((b, j) => b.map((c) => corr(cols[c], Z[j]))),
      n,
    );
    if (!next) return null;
    let diff = 0;
    next.w.forEach((ws, j) => ws.forEach((x, k) => (diff = Math.max(diff, Math.abs(x - cur!.w[j][k])))));
    cur = next;
    if (diff < STOP_CRITERION) {
      converged = true;
      break;
    }
  }
  let { w, Y } = cur;
  if (ref) {
    // A construct's sign is arbitrary: keep each subsample's construct pointing the same way.
    w = w.map((ws, j) => (ws.reduce((s, x, k) => s + x * (ref[j][k] ?? 0), 0) < 0 ? ws.map((x) => -x) : ws));
    Y = Y.map((y, j) => (w[j] === cur!.w[j] ? y : y.map((x) => -x)));
  }
  return { w, Y, iterations, converged };
}

function loadingsOf(cols: Vec[], spec: Spec, Y: Vec[]) {
  return spec.blocks.map((b, j) => b.map((c) => corr(cols[c], Y[j])));
}

/** Path coefficients in model.paths order (NaN for a path that was not estimated). */
function pathsOf(spec: Spec, Y: Vec[], model: PlsModel): number[] | null {
  const index = new Map(model.constructs.map((c, i) => [c.id, i]));
  const beta = new Map<string, number>();
  for (let j = 0; j < spec.pred.length; j++) {
    if (!spec.pred[j].length) continue;
    const reg = ols(
      Y[j],
      spec.pred[j].map((i) => Y[i]),
    );
    if (!reg) return null;
    spec.pred[j].forEach((i, k) => beta.set(`${i}>${j}`, reg.beta[k]));
  }
  return model.paths.map((p) => beta.get(`${index.get(p.from)}>${index.get(p.to)}`) ?? NaN);
}

// ------------------------------------------------------------------ results

export interface IndicatorResult {
  id: string;
  loading: number;
  weight: number;
  vif: number | null;
}
export interface ConstructResult {
  id: string;
  name: string;
  indicators: IndicatorResult[];
  alpha: number | null;
  /** Composite reliability (rho_c). */
  cr: number | null;
  ave: number | null;
  r2: number | null;
  r2adj: number | null;
}
export interface PathResult {
  from: string;
  to: string;
  beta: number;
  /** Collinearity among the predictors of `to`. */
  vif: number | null;
  /** Effect size f². */
  f2: number | null;
}
export interface PlsResult {
  n: number;
  iterations: number;
  converged: boolean;
  constructs: ConstructResult[];
  /** Latent variable correlations (Fornell-Larcker off-diagonal). */
  lvCorr: number[][];
  htmt: (number | null)[][];
  paths: PathResult[];
  /** Whether every construct's √AVE is above its correlations with the others. */
  fornellLarcker: boolean | null;
  warnings: PlsWarning[];
}

export type PlsRun = { ok: true; result: PlsResult } | { ok: false; issues: PlsIssue[] };

/** The smallest sample the "10 times" rule accepts: 10 × the most arrows pointing at one construct, and never under 30. */
export function minimumSample(model: PlsModel): number {
  const arrows = new Map<string, number>();
  for (const p of model.paths) arrows.set(p.to, (arrows.get(p.to) ?? 0) + 1);
  return Math.max(30, 10 * Math.max(0, ...arrows.values()));
}

export function runPls(prep: Prepared, model: PlsModel): PlsRun {
  const issues = modelIssues(model);
  const spec = buildSpec(prep, model);
  spec.blocks.forEach((b, j) => {
    if (!b.length && model.constructs[j].indicators.length) issues.push({ code: "empty_construct", construct: model.constructs[j].name });
  });
  const n = prep.rows.length;
  const need = Math.max(5, ...spec.pred.map((p) => p.length + 2));
  if (n < need) issues.push({ code: "few_rows", n, need });
  if (issues.length) return { ok: false, issues };

  const cols = columnsOf(prep.rows, prep.columns.length);
  const f = cols && fit(cols, spec, n);
  const betas = cols && f && pathsOf(spec, f.Y, model);
  if (!cols || !f || !betas) return { ok: false, issues: [{ code: "collinear" }] };

  const warnings: PlsWarning[] = [...prep.warnings];
  const min = minimumSample(model);
  if (n < min) warnings.push({ code: "small_sample", n, need: min });
  if (!f.converged) warnings.push({ code: "not_converged", iterations: f.iterations });

  const load = loadingsOf(cols, spec, f.Y);
  const constructs: ConstructResult[] = model.constructs.map((c, j) => {
    const block = spec.blocks[j];
    const k = block.length;
    const R = corrMatrix(block.map((i) => cols[i]));
    const vif = vifs(R);
    const lam = load[j];
    const sumL = lam.reduce((a, b) => a + b, 0);
    const sumR = R.flat().reduce((a, b) => a + b, 0);
    const indicators = block.map((col, i) => {
      const id = prep.columns[col];
      if (lam[i] < 0) warnings.push({ code: "negative_loading", indicator: id, construct: c.name });
      if ((vif[i] ?? 0) > 5) warnings.push({ code: "indicator_vif", indicator: id, vif: vif[i]! });
      return { id, loading: lam[i], weight: f.w[j][i], vif: vif[i] };
    });
    if (k === 1) warnings.push({ code: "single_item", construct: c.name });
    if (!spec.pred[j].length && !spec.succ[j].length) warnings.push({ code: "unlinked", construct: c.name });
    const reg = spec.pred[j].length ? ols(
      f.Y[j],
      spec.pred[j].map((i) => f.Y[i]),
    ) : null;
    const p = spec.pred[j].length;
    return {
      id: c.id,
      name: c.name,
      indicators,
      alpha: k > 1 ? (k / (k - 1)) * (1 - k / sumR) : null,
      cr: k > 1 ? sumL ** 2 / (sumL ** 2 + lam.reduce((a, l) => a + (1 - l * l), 0)) : null,
      ave: k > 1 ? lam.reduce((a, l) => a + l * l, 0) / k : null,
      r2: reg ? reg.r2 : null,
      r2adj: reg && n - p - 1 > 0 ? 1 - ((1 - reg.r2) * (n - 1)) / (n - p - 1) : null,
    };
  });

  const lvCorr = corrMatrix(f.Y);
  const fornellLarcker = constructs.every((c) => c.ave !== null)
    ? constructs.every((c, j) => lvCorr[j].every((r, i) => i === j || Math.sqrt(c.ave!) > Math.abs(r)))
    : null;

  // Heterotrait-monotrait ratio, from the indicator correlations.
  const monotrait = spec.blocks.map((b) => {
    if (b.length < 2) return null;
    let s = 0;
    let m = 0;
    for (let a = 0; a < b.length; a++) {
      for (let c = a + 1; c < b.length; c++) {
        s += corr(cols[b[a]], cols[b[c]]);
        m++;
      }
    }
    return s / m;
  });
  const htmt = spec.blocks.map((bi, i) =>
    spec.blocks.map((bj, j) => {
      const mi = monotrait[i];
      const mj = monotrait[j];
      if (i === j || mi === null || mj === null || mi <= 0 || mj <= 0) return null;
      let s = 0;
      for (const a of bi) for (const c of bj) s += corr(cols[a], cols[c]);
      return Math.abs(s / (bi.length * bj.length)) / Math.sqrt(mi * mj);
    }),
  );

  const index = new Map(model.constructs.map((c, i) => [c.id, i]));
  const paths: PathResult[] = model.paths.map((p, k) => {
    const j = index.get(p.to)!;
    const preds = spec.pred[j];
    const pos = preds.indexOf(index.get(p.from)!);
    const vif = preds.length > 1 ? vifs(corrMatrix(preds.map((i) => f.Y[i])))[pos] : null;
    if ((vif ?? 0) > 5) warnings.push({ code: "inner_vif", from: p.from, to: p.to, vif: vif! });
    const full = constructs[j].r2 ?? 0;
    const without = ols(
      f.Y[j],
      preds.filter((i) => i !== preds[pos]).map((i) => f.Y[i]),
    );
    return {
      from: p.from,
      to: p.to,
      beta: betas[k],
      vif,
      f2: without && full < 1 ? (full - without.r2) / (1 - full) : null,
    };
  });

  return { ok: true, result: { n, iterations: f.iterations, converged: f.converged, constructs, lvCorr, htmt, paths, fornellLarcker, warnings } };
}

// ------------------------------------------------------------------ bootstrapping

export interface BootStat {
  mean: number;
  sd: number;
  /** null when the estimate did not vary across subsamples. */
  t: number | null;
  p: number | null;
  lo: number;
  hi: number;
}
export interface BootResult {
  subsamples: number;
  seed: number;
  failed: number;
  paths: (BootStat | null)[];
  /** Per construct, per indicator. */
  loadings: (BootStat | null)[][];
}

/** A small, fast seeded random number generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted: number[], q: number) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function stat(original: number, draws: number[]): BootStat | null {
  if (draws.length < 2 || !Number.isFinite(original)) return null;
  const mean = draws.reduce((a, b) => a + b, 0) / draws.length;
  const sd = sdOf(draws);
  const sorted = [...draws].sort((a, b) => a - b);
  const t = sd > 1e-12 ? Math.abs(original) / sd : null;
  return { mean, sd, t, p: t === null ? null : pTwoTailed(t, draws.length - 1), lo: quantile(sorted, 0.025), hi: quantile(sorted, 0.975) };
}

/**
 * Resample the respondents `subsamples` times. Runs in short slices so the page stays usable;
 * onProgress(done) after each slice; stop by making cancelled() return true.
 */
export async function bootstrapPls(
  prep: Prepared,
  model: PlsModel,
  result: PlsResult,
  subsamples: number,
  seed: number,
  onProgress: (done: number) => void,
  cancelled: () => boolean,
): Promise<BootResult | null> {
  const spec = buildSpec(prep, model);
  const n = prep.rows.length;
  const ref = result.constructs.map((c) => c.indicators.map((i) => i.weight));
  const random = rng(seed);
  const pathDraws: number[][] = model.paths.map(() => []);
  const loadDraws: number[][][] = spec.blocks.map((b) => b.map(() => []));
  let failed = 0;
  let done = 0;
  while (done < subsamples) {
    if (cancelled()) return null;
    const until = performance.now() + 30;
    while (done < subsamples && performance.now() < until) {
      done++;
      const pick = new Int32Array(n);
      for (let i = 0; i < n; i++) pick[i] = Math.floor(random() * n);
      const cols = columnsOf(prep.rows, prep.columns.length, pick);
      const f = cols && fit(cols, spec, n, ref);
      const betas = cols && f && pathsOf(spec, f.Y, model);
      if (!cols || !f || !betas) {
        failed++;
        continue;
      }
      betas.forEach((b, k) => Number.isFinite(b) && pathDraws[k].push(b));
      loadingsOf(cols, spec, f.Y).forEach((ls, j) => ls.forEach((l, i) => loadDraws[j][i].push(l)));
    }
    onProgress(done);
    await new Promise((r) => setTimeout(r, 0));
  }
  return {
    subsamples,
    seed,
    failed,
    paths: result.paths.map((p, k) => stat(p.beta, pathDraws[k])),
    loadings: result.constructs.map((c, j) => c.indicators.map((ind, i) => stat(ind.loading, loadDraws[j][i]))),
  };
}

// ------------------------------------------------------------------ t distribution

function lgamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const z = x - 1;
  let a = c[0];
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

function betacf(a: number, b: number, x: number): number {
  const TINY = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return h;
}

/** Regularized incomplete beta function I_x(a, b). */
function ibeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Two-tailed p value of a t statistic with df degrees of freedom. */
export function pTwoTailed(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.min(1, Math.max(0, ibeta(df / (df + t * t), df / 2, 0.5)));
}
