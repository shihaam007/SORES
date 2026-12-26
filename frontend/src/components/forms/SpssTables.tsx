"use client";

import type { FormResults, Question, QuestionSummary } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";

/*
 * Read-only SPSS-style tables, calculated here from the summary the page already has
 * (per-option counts), so no extra request and no backend change:
 * - Frequency table for every choice question (multiple choice, dropdown, checkboxes, scale).
 * - Descriptive statistics only for real numbers: linear scales, and short answers set to
 *   "number" validation. Category answers (names, cities, majors) are never numbered.
 */

type Row = { label: string; count: number };

const pct1 = (n: number, base: number) => (base ? ((n / base) * 100).toFixed(1) : "0.0");
const num = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(2));

/** Values with how often each was given (only for questions that hold real numbers). */
function numericValues(s: QuestionSummary, q: Question | undefined): { pairs: [number, number][]; complete: boolean } | null {
  if (s.type === "linear_scale") {
    return { pairs: (s.choices ?? []).map((c) => [Number(c.label), c.count] as [number, number]), complete: true };
  }
  if (s.type === "short_text" && q?.validation?.kind === "number") {
    const top = s.top ?? [];
    const pairs = top.map((x) => [Number(x.label), x.count] as [number, number]);
    // The summary lists at most the 10 most frequent answers: only use it when it covers every answer.
    const complete = top.reduce((n, x) => n + x.count, 0) === s.answered && pairs.every(([v]) => Number.isFinite(v));
    return { pairs, complete };
  }
  return null;
}

function describe(pairs: [number, number][]) {
  const data = pairs.filter(([, c]) => c > 0).sort((a, b) => a[0] - b[0]);
  const n = data.reduce((s, [, c]) => s + c, 0);
  if (!n) return { n, mean: null, median: null, mode: null, multiMode: false, sd: null, min: null, max: null };
  const mean = data.reduce((s, [v, c]) => s + v * c, 0) / n;
  // Sample standard deviation (n − 1), as SPSS reports it.
  const sd = n > 1 ? Math.sqrt(data.reduce((s, [v, c]) => s + c * (v - mean) ** 2, 0) / (n - 1)) : null;
  const at = (k: number) => {
    let seen = 0;
    for (const [v, c] of data) {
      seen += c;
      if (k < seen) return v;
    }
    return data[data.length - 1][0];
  };
  const median = n % 2 ? at((n - 1) / 2) : (at(n / 2 - 1) + at(n / 2)) / 2;
  const top = Math.max(...data.map(([, c]) => c));
  const modes = data.filter(([, c]) => c === top);
  return { n, mean, median, mode: modes[0][0], multiMode: modes.length > 1, sd, min: data[0][0], max: data[data.length - 1][0] };
}

export function SpssTables({ results, questions, t }: { results: FormResults; questions: Question[]; t: FormsText }) {
  const s = t.results.spss;
  const total = results.total;
  const byId = new Map(questions.map((q) => [q.id, q]));
  const choiceQs = results.questions.filter((q) => q.choices && q.choices.length);
  const numeric = results.questions
    .map((q) => ({ q, values: numericValues(q, byId.get(q.question_id)) }))
    .filter((x): x is { q: QuestionSummary; values: NonNullable<ReturnType<typeof numericValues>> } => x.values !== null);
  const described = numeric.filter((x) => x.values.complete);
  const skipped = numeric.length - described.length;
  const stats = described.map(({ q, values }) => ({ q, d: describe(values.pairs) }));
  const anyMultiMode = stats.some((x) => x.d.multiMode);

  return (
    <section aria-labelledby="spss-title" className="space-y-4">
      <div>
        <h3 id="spss-title" className="font-display text-lg">
          {s.title}
        </h3>
        <p className="text-sm text-muted">{s.subtitle}</p>
      </div>

      {/* Descriptive statistics */}
      <Block title={s.descriptives}>
        {stats.length ? (
          <>
            <Table
              head={[t.results.question, s.nValid, s.missing, s.mean, s.median, s.mode, s.sd, s.min, s.max]}
              rows={stats.map(({ q, d }) => [
                q.label || t.common.untitledQuestion,
                String(d.n),
                String(Math.max(0, total - d.n)),
                num(d.mean),
                num(d.median),
                d.mode === null ? "—" : `${num(d.mode)}${d.multiMode ? "ᵃ" : ""}`,
                num(d.sd),
                num(d.min),
                num(d.max),
              ])}
            />
            {anyMultiMode && <Note>ᵃ {s.multiMode}</Note>}
          </>
        ) : (
          <p className="text-sm text-muted">{s.noNumeric}</p>
        )}
        {skipped > 0 && <Note>{s.numericSkipped(skipped)}</Note>}
      </Block>

      {/* Frequency tables */}
      <Block title={s.frequencies}>
        {choiceQs.length ? (
          <div className="space-y-5">
            {choiceQs.map((q) => (
              <Frequency key={q.question_id} q={q} total={total} t={t} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t.results.noData}</p>
        )}
      </Block>
    </section>
  );
}

/** One SPSS frequency table (also used by the Data Extract workbook). */
export function frequencyTable(q: QuestionSummary, total: number, t: FormsText) {
  const s = t.results.spss;
  const multi = q.type === "checkboxes"; // several answers per person: no cumulative column
  const rows: Row[] = (q.choices ?? []).map((c) => ({ label: c.label, count: c.count }));
  const valid = q.answered;
  const missing = Math.max(0, total - valid);
  const body = rows.map((r, i) => {
    const cum = rows.slice(0, i + 1).reduce((n, x) => n + x.count, 0);
    return [r.label || "—", String(r.count), pct1(r.count, total), pct1(r.count, valid), multi ? "—" : pct1(cum, valid)];
  });
  if (missing) body.push([s.missing, String(missing), pct1(missing, total), "", ""]);
  const head = [s.option, s.frequency, s.percent, s.validPercent, s.cumulative];
  const foot = [s.total, String(total), total ? "100.0" : "0.0", multi || !valid ? "" : "100.0", ""];
  return { head, body, foot, multi };
}

function Frequency({ q, total, t }: { q: QuestionSummary; total: number; t: FormsText }) {
  const s = t.results.spss;
  const { head, body, foot, multi } = frequencyTable(q, total, t);
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium" dir="auto">
        {q.label || t.common.untitledQuestion}
      </p>
      <Table head={head} rows={body} foot={foot} />
      {multi && <Note>{s.multiAnswer}</Note>}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <h4 className="mb-3 font-medium">{title}</h4>
      {children}
    </div>
  );
}

function Table({ head, rows, foot }: { head: string[]; rows: string[][]; foot?: string[] }) {
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full border-collapse border border-slate-400 text-sm tabular-nums">
        <thead>
          <tr className="bg-slate-700 text-white">
            {head.map((h, i) => (
              <th key={i} scope="col" className={`border border-slate-500 px-3 py-2 font-semibold ${i ? "text-end" : "text-start"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="even:bg-slate-50">
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="border border-slate-300 px-3 py-1.5 text-start font-normal break-words" dir="auto">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="border border-slate-300 px-3 py-1.5 text-end whitespace-nowrap">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="border-t-2 border-slate-500 font-semibold">
              {foot.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="border border-slate-300 px-3 py-1.5 text-start">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="border border-slate-300 px-3 py-1.5 text-end whitespace-nowrap">
                    {c}
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-xs text-muted">{children}</p>;
}
