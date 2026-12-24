"use client";

import { useMemo, useState } from "react";
import { exportSpss, type FormDetail, type FormResults, type Question, type QuestionSummary } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import { fieldBase } from "./parts";
import { PlsSem } from "./PlsSem";
import { SpssTables } from "./SpssTables";

/**
 * Responses → Analyze: headline numbers, a district breakdown, a gender split and the most
 * common answer to every other choice question. Everything is computed from the Summary
 * data already loaded, so the tab opens instantly and adds no requests.
 */

type Item = { label: string; count: number };

// Fixed categorical order (validated for colour-blind separation and contrast on white):
// blue, orange, teal. Further groups fold into a neutral "Other".
const SLOTS = ["#1a49e0", "#e8590c", "#0f9d8a"];
const OTHER = "#9aa3b5";

const words = (s: string) => s.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// District: strong words score 2, broader place words 1 (English, Somali, Arabic).
const DISTRICT_STRONG = ["district", "districts", "degmo", "degmada", "degmadaada", "degmooyinka", "مديرية", "المديرية", "مديريتك"];
const DISTRICT_WEAK = ["region", "gobol", "gobolka", "city", "town", "village", "area", "neighborhood", "neighbourhood", "xaafad", "xaafadda", "magaalada", "tuulada", "منطقة", "المنطقة", "مدينة", "المدينة", "محافظة", "المحافظة", "حي", "الحي"];
const GENDER_WORDS = ["gender", "sex", "jinsi", "jinsiga", "jinsigaaga", "jinsigaga", "جنس", "الجنس", "النوع"];
const MALE = ["male", "man", "men", "boy", "lab", "rag", "nin", "ذكر", "ذكور", "رجل"];
const FEMALE = ["female", "woman", "women", "girl", "dheddig", "naag", "haween", "gabadh", "أنثى", "انثى", "إناث", "اناث", "امرأة"];

const isMale = (label: string) => MALE.includes(words(label)[0] ?? "");
const isFemale = (label: string) => FEMALE.includes(words(label)[0] ?? "");

function districtScore(q: QuestionSummary) {
  const w = words(q.label);
  if (w.some((x) => DISTRICT_STRONG.includes(x))) return 2;
  if (w.some((x) => DISTRICT_WEAK.includes(x))) return 1;
  return 0;
}

function genderScore(q: QuestionSummary) {
  if (!q.choices) return 0;
  const byLabel = words(q.label).some((x) => GENDER_WORDS.includes(x)) ? 2 : 0;
  const byChoices = q.choices.some((c) => isMale(c.label)) && q.choices.some((c) => isFemale(c.label)) ? 1 : 0;
  return byLabel + byChoices;
}

const canBeDistrict = (q: QuestionSummary) => (!!q.choices && q.type !== "linear_scale") || q.type === "short_text";
const canBeGender = (q: QuestionSummary) => !!q.choices && q.type !== "linear_scale";

function best(list: QuestionSummary[], score: (q: QuestionSummary) => number) {
  let pick: QuestionSummary | null = null;
  let top = 0;
  for (const q of list) {
    const s = score(q);
    if (s > top) [pick, top] = [q, s];
  }
  return pick?.question_id ?? "";
}

/** A choice question's counts, or a short-text question's most frequent answers, largest first. */
function itemsOf(q: QuestionSummary | undefined): Item[] {
  if (!q) return [];
  const raw = q.choices ? q.choices.map((c) => ({ label: c.label, count: c.count })) : (q.top ?? []);
  return raw.filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
}

const pct = (n: number, base: number) => (base ? Math.round((n / base) * 100) : 0);

export function AnalyzePanel({ results, questions, t, form }: { results: FormResults; questions: Question[]; t: FormsText; form?: FormDetail }) {
  const districtOptions = useMemo(() => results.questions.filter(canBeDistrict), [results.questions]);
  const genderOptions = useMemo(() => results.questions.filter(canBeGender), [results.questions]);
  const [districtId, setDistrictId] = useState(() => best(districtOptions, districtScore));
  const [genderId, setGenderId] = useState(() => best(genderOptions, genderScore));

  const district = results.questions.find((q) => q.question_id === districtId);
  const gender = results.questions.find((q) => q.question_id === genderId);
  const districts = itemsOf(district);
  const genders = (gender?.choices ?? []).map((c) => ({ label: c.label, count: c.count }));
  const genderBase = gender?.answered ?? 0;
  const last7 = results.timeline.slice(-7).reduce((n, d) => n + d.count, 0);

  // Male / female cards: matched by the choice words, else the first two choices.
  const male = genders.filter((g) => isMale(g.label));
  const female = genders.filter((g) => isFemale(g.label));
  const pair: { label: string; count: number }[] =
    male.length || female.length
      ? [
          { label: t.results.male, count: male.reduce((n, g) => n + g.count, 0) },
          { label: t.results.female, count: female.reduce((n, g) => n + g.count, 0) },
        ]
      : genders.slice(0, 2);

  const others = results.questions.filter(
    (q) => q.question_id !== districtId && q.question_id !== genderId && (q.choices || q.type === "linear_scale") && q.answered > 0,
  );

  return (
    <div className="space-y-4">
      {form && <SpssExport form={form} disabled={!results.total} t={t} />}

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t.results.total} value={String(results.total)} />
        <Stat label={t.results.last7} value={String(last7)} />
        <Stat
          label={t.results.topDistrict}
          value={districts[0]?.label ?? "—"}
          note={districts[0] ? t.results.shareOf(districts[0].count, pct(districts[0].count, district?.answered ?? 0)) : undefined}
          wide
        />
        {gender && genderBase > 0
          ? pair.map((g) => <Stat key={g.label} label={g.label} value={`${pct(g.count, genderBase)}%`} note={String(g.count)} />)
          : [t.results.male, t.results.female].map((l) => <Stat key={l} label={l} value="—" />)}
      </div>

      {/* Which questions to analyse */}
      <div className="grid gap-3 rounded-xl border border-line bg-white p-4 shadow-soft sm:grid-cols-2">
        <Picker label={t.results.districtQuestion} value={districtId} onChange={setDistrictId} options={districtOptions} t={t} />
        <Picker label={t.results.genderQuestion} value={genderId} onChange={setGenderId} options={genderOptions} t={t} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t.results.byDistrict} subtitle={district ? district.label || t.common.untitledQuestion : undefined}>
          {!district ? (
            <p className="text-sm text-muted">{t.results.noDistrict}</p>
          ) : districts.length ? (
            <Bars items={fold(districts, 12, t.results.other)} base={district.answered} />
          ) : (
            <p className="text-sm text-muted">{t.results.noData}</p>
          )}
        </Card>
        <Card title={t.results.byGender} subtitle={gender ? gender.label || t.common.untitledQuestion : undefined}>
          {!gender ? (
            <p className="text-sm text-muted">{t.results.noGender}</p>
          ) : genderBase ? (
            <Split items={genders} base={genderBase} t={t} />
          ) : (
            <p className="text-sm text-muted">{t.results.noData}</p>
          )}
        </Card>
      </div>

      {others.length > 0 && (
        <section aria-labelledby="insights-title">
          <h3 id="insights-title" className="mb-3 font-display text-lg">
            {t.results.insights}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((q) => (
              <Insight key={q.question_id} q={q} total={results.total} question={questions.find((x) => x.id === q.question_id)} t={t} />
            ))}
          </div>
        </section>
      )}

      <SpssTables results={results} questions={questions} t={t} />

      {form && results.total > 0 && <PlsSem form={form} questions={questions} />}
    </div>
  );
}

/** SPSS-ready coded data (CSV, UTF-8) and the JSON codebook that explains every code. */
function SpssExport({ form, disabled, t }: { form: FormDetail; disabled: boolean; t: FormsText }) {
  const s = t.results.spssExport;
  const [busy, setBusy] = useState<"csv" | "codebook" | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function get(kind: "csv" | "codebook") {
    setBusy(kind);
    setError(null);
    try {
      await exportSpss(form.id, form.title, kind);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setBusy(null);
    }
  }
  const btn =
    "inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-medium text-primary transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-4 shadow-soft">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{s.title}</p>
        <p className="text-sm text-muted">{s.hint}</p>
      </div>
      <button type="button" className={btn} onClick={() => get("csv")} disabled={disabled || busy !== null}>
        {busy === "csv" ? t.common.loading : s.data}
      </button>
      <button type="button" className={btn} onClick={() => get("codebook")} disabled={disabled || busy !== null}>
        {busy === "codebook" ? t.common.loading : s.codebook}
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function fold(items: Item[], max: number, other: string): Item[] {
  if (items.length <= max) return items;
  const rest = items.slice(max - 1).reduce((n, x) => n + x.count, 0);
  return [...items.slice(0, max - 1), { label: other, count: rest }];
}

function Stat({ label, value, note, wide }: { label: string; value: string; note?: string; wide?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border border-line bg-white p-4 shadow-soft ${wide ? "col-span-2 lg:col-span-1" : ""}`}>
      <p className="truncate text-xs font-medium text-muted">{label}</p>
      <p className="mt-1.5 truncate font-display text-[26px] leading-tight text-primary" dir="auto" title={value}>
        {value}
      </p>
      {note && <p className="mt-0.5 text-xs text-muted tabular-nums">{note}</p>}
    </div>
  );
}

function Picker({
  label,
  value,
  onChange,
  options,
  t,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: QuestionSummary[];
  t: FormsText;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`w-full ${fieldBase}`}>
        <option value="">{t.results.noneOption}</option>
        {options.map((q) => (
          <option key={q.question_id} value={q.question_id}>
            {q.label || t.common.untitledQuestion}
          </option>
        ))}
      </select>
    </label>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <figure className="min-w-0 rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <figcaption className="mb-4">
        <span className="block font-medium">{title}</span>
        {subtitle && (
          <span className="mt-0.5 block truncate text-sm text-muted" dir="auto">
            {subtitle}
          </span>
        )}
      </figcaption>
      {children}
    </figure>
  );
}

/** Horizontal bars, one series in the brand blue, the count at each bar's tip. */
function Bars({ items, base }: { items: Item[]; base: number }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-2">
      {items.map((c) => {
        const p = pct(c.count, base);
        return (
          <li key={c.label} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 text-sm">
            <span className="truncate" dir="auto" title={c.label}>
              {c.label}
            </span>
            <span className="group relative flex items-center gap-2" title={`${c.label}: ${c.count} (${p}%)`}>
              <span className="h-5 rounded-e bg-accent" style={{ width: `${Math.max(2, (c.count / max) * 80)}%` }} aria-hidden />
              <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                <span className="text-primary">{c.count}</span>
                <span className="text-xs text-muted">{p}%</span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** One 100% bar split by group, with a legend that carries each group's count and share. */
function Split({ items, base, t }: { items: Item[]; base: number; t: FormsText }) {
  const shown = items.slice(0, SLOTS.length);
  const rest = items.slice(SLOTS.length).reduce((n, x) => n + x.count, 0);
  const groups = [...shown.map((g, i) => ({ ...g, color: SLOTS[i] })), ...(rest ? [{ label: t.results.other, count: rest, color: OTHER }] : [])];
  const sum = Math.max(1, groups.reduce((n, g) => n + g.count, 0));
  return (
    <div>
      <div className="flex h-7 gap-0.5 overflow-hidden rounded-md bg-white" role="img" aria-label={groups.map((g) => `${g.label}: ${pct(g.count, base)}%`).join(", ")}>
        {groups
          .filter((g) => g.count > 0)
          .map((g) => (
            <span
              key={g.label}
              className="h-full first:rounded-s-md last:rounded-e-md"
              style={{ width: `${(g.count / sum) * 100}%`, background: g.color }}
              title={`${g.label}: ${g.count} (${pct(g.count, base)}%)`}
            />
          ))}
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {groups.map((g) => (
          <li key={g.label} className="flex items-center gap-2.5">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: g.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {g.label}
            </span>
            <span className="tabular-nums text-primary">{pct(g.count, base)}%</span>
            <span className="w-10 text-end text-xs text-muted tabular-nums">{g.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Insight({ q, total, question, t }: { q: QuestionSummary; total: number; question?: Question; t: FormsText }) {
  let big = "—";
  let line = t.results.noData;
  if (q.type === "linear_scale" && q.average != null) {
    const min = question?.options.min ?? 1;
    const max = question?.options.max ?? 5;
    big = String(q.average);
    line = t.results.scaleAverage(q.average, min, max);
  } else if (q.choices) {
    const top = [...q.choices].sort((a, b) => b.count - a.count)[0];
    if (top && top.count) {
      const p = pct(top.count, q.answered);
      big = `${p}%`;
      line = t.results.chose(p, top.label);
    }
  }
  return (
    <div className="min-w-0 rounded-xl border border-line bg-white p-4 shadow-soft">
      <p className="line-clamp-2 text-sm font-medium" dir="auto">
        {q.label || t.common.untitledQuestion}
      </p>
      <p className="mt-2 font-display text-[26px] leading-tight text-accent">{big}</p>
      <p className="mt-0.5 text-sm text-primary" dir="auto">
        {line}
      </p>
      <p className="mt-2 text-xs text-muted">{t.results.answeredOf(q.answered, total)}</p>
    </div>
  );
}
