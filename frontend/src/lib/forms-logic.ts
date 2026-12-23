// Client-side mirror of backend/forms/answers.py + schema.py: answer checks, section routing and
// builder defaults. The server repeats every check; this only gives respondents instant feedback.

import { CONDITION_SOURCES, type AnswerValue, type FileKind, type GpsAnswer, type Question, type QuestionLogic, type QuestionType, type Section } from "./forms-api";
import type { FormsText } from "./forms-text";

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16),
      );
export const shortId = () => newId().replace(/-/g, "").slice(0, 12);

export function optionLabel(t: FormsText, n: number) {
  return t.builder.optionN(n);
}

/** Options a question gets when created or switched to another type (keeps choices when it can). */
export function defaultOptions(type: QuestionType, t: FormsText, prev?: Question["options"]): Question["options"] {
  switch (type) {
    case "multiple_choice":
    case "checkboxes":
    case "dropdown":
      return { choices: prev?.choices?.length ? prev.choices : [{ id: shortId(), label: optionLabel(t, 1) }] };
    case "linear_scale":
      return { min: 1, max: 5, min_label: "", max_label: "" };
    case "grid":
      return {
        rows: prev?.rows?.length ? prev.rows : [{ id: shortId(), label: t.builder.rowN(1) }],
        columns: prev?.columns?.length ? prev.columns : [{ id: shortId(), label: t.builder.columnN(1) }],
        multiple: false,
      };
    case "file_upload":
      return { max_files: 1, max_size_mb: 10, types: [] };
    default:
      return {};
  }
}

export function newQuestion(type: QuestionType, t: FormsText): Question {
  return { id: newId(), type, label: "", help_text: "", required: false, options: defaultOptions(type, t), validation: {}, logic: {} };
}

export function newSection(): Section {
  return { id: newId(), title: "", description: "", go_to: "", questions: [] };
}

/** Change a question's type, keeping what still makes sense. */
export function retype(q: Question, type: QuestionType, t: FormsText): Question {
  const keepsValidation =
    (type === "short_text" && (q.type === "short_text" || q.type === "paragraph")) ||
    (type === "paragraph" && q.type === "short_text" && ["length", "regex"].includes(q.validation.kind ?? ""));
  return {
    ...q,
    type,
    options: defaultOptions(type, t, q.options),
    validation: keepsValidation ? q.validation : {},
    logic: keepLogic(q.logic, ["multiple_choice", "dropdown"].includes(type) ? q.logic.routes : undefined),
  };
}

/** Logic with these routes (or none), keeping the question's visibility rule. */
export function keepLogic(logic: QuestionLogic, routes: Record<string, string> | undefined): QuestionLogic {
  return { ...(routes ? { routes } : {}), ...(logic.show_if ? { show_if: logic.show_if } : {}) };
}

/** Copy of a question with fresh ids (also for its choices, so routes are remapped). */
export function duplicateQuestion(q: Question): Question {
  const map = new Map<string, string>();
  const fresh = (items?: { id: string; label: string }[]) =>
    items?.map((c) => {
      const id = shortId();
      map.set(c.id, id);
      return { ...c, id };
    });
  const options = { ...q.options, choices: fresh(q.options.choices), rows: fresh(q.options.rows), columns: fresh(q.options.columns) };
  for (const k of ["choices", "rows", "columns"] as const) if (!options[k]) delete options[k];
  const routes = q.logic.routes
    ? Object.fromEntries(Object.entries(q.logic.routes).map(([k, v]) => [map.get(k) ?? k, v]))
    : undefined;
  return { ...q, id: newId(), options, logic: keepLogic(q.logic, routes) };
}

// ------------------------------------------------------------------ answering

export type Answers = Record<string, AnswerValue>;

export function isEmpty(v: unknown) {
  return (
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0)
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function rangeMessage(t: FormsText, v: { min?: number; max?: number }, unit: "number" | "length") {
  return t.validate.range(unit, v.min, v.max);
}

/** Error text for one answer, or null. `newFiles` counts files picked but not uploaded yet. */
export function checkAnswer(q: Question, value: AnswerValue | undefined, t: FormsText, newFiles = 0): string | null {
  if (q.type === "gps") {
    if (isEmpty(value)) return q.required ? t.validate.required : null;
    const p = value as GpsAnswer;
    const ok = typeof p.lat === "number" && typeof p.lng === "number" && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
    return ok ? null : t.validate.gps;
  }
  if (q.type === "file_upload") {
    const total = (Array.isArray(value) ? value.length : 0) + newFiles;
    if (!total) return q.required ? t.validate.required : null;
    if (total > (q.options.max_files ?? 1)) return t.validate.tooManyFiles(q.options.max_files ?? 1);
    return null;
  }
  if (isEmpty(value)) return q.required ? t.validate.required : null;
  const v = q.validation;
  if (q.type === "short_text" || q.type === "paragraph") {
    const text = String(value).trim();
    if (!text) return q.required ? t.validate.required : null;
    const limit = q.type === "short_text" ? 1000 : 10000;
    if (text.length > limit) return t.validate.range("length", undefined, limit);
    if (v.kind === "email" && !EMAIL_RE.test(text)) return v.message || t.validate.email;
    if (v.kind === "url" && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(text)) return v.message || t.validate.url;
    if (v.kind === "number") {
      const n = Number(text);
      if (!Number.isFinite(n) || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return v.message || t.validate.number;
      if (v.integer && !Number.isInteger(n)) return v.message || t.validate.integer;
      if ((v.min !== undefined && n < v.min) || (v.max !== undefined && n > v.max)) return v.message || rangeMessage(t, v, "number");
    }
    if (v.kind === "length" && ((v.min !== undefined && text.length < v.min) || (v.max !== undefined && text.length > v.max)))
      return v.message || rangeMessage(t, v, "length");
    if (v.kind === "regex" && v.pattern) {
      try {
        if (!new RegExp(`^(?:${v.pattern})$`, "u").test(text)) return v.message || t.validate.pattern;
      } catch {
        /* the server decides */
      }
    }
    return null;
  }
  if (q.type === "checkboxes" && Array.isArray(value)) {
    const n = value.length;
    if ((v.min !== undefined && n < v.min) || (v.max !== undefined && n > v.max)) return v.message || t.validate.select(v.min, v.max);
  }
  if (q.type === "grid") {
    const rows = q.options.rows ?? [];
    const answered = rows.filter((r) => !isEmpty((value as Record<string, unknown>)[r.id])).length;
    if (q.required && answered < rows.length) return t.validate.everyRow;
  }
  if (q.type === "date" && (!DATE_RE.test(String(value)) || Number.isNaN(Date.parse(String(value)))))
    return t.validate.date;
  if (q.type === "time" && !TIME_RE.test(String(value))) return t.validate.time;
  return null;
}

// ------------------------------------------------------------------ visibility rules (logic.show_if)

const norm = (v: unknown) => String(v).trim().toLowerCase();

/**
 * Does the question's visibility rule hold for these answers? Same rule as is_visible() in
 * backend/forms/answers.py. A rule pointing at a question that no longer exists is ignored.
 */
export function isVisible(q: Question, answers: Answers, known?: Set<string>): boolean {
  const rule = q.logic.show_if;
  if (!rule || (known && !known.has(rule.question))) return true;
  const value = answers[rule.question];
  const target = norm(rule.value);
  let equal = false;
  let includes = false;
  if (Array.isArray(value)) {
    const items = (value as unknown[]).map(norm);
    equal = items.length === 1 && items[0] === target;
    includes = items.includes(target);
  } else if (!isEmpty(value)) {
    equal = norm(value) === target;
    includes = norm(value).includes(target);
  }
  return rule.op === "equals" ? equal : rule.op === "not_equals" ? !equal : includes;
}

/**
 * Answers with hidden questions taken out (in form order, so hiding one question can hide
 * the questions that depend on it), and the ids of the hidden questions.
 */
export function applyVisibility(sections: Section[], answers: Answers): { answers: Answers; hidden: Set<string> } {
  const known = new Set(sections.flatMap((s) => s.questions.map((q) => q.id)));
  const out: Answers = { ...answers };
  const hidden = new Set<string>();
  for (const s of sections)
    for (const q of s.questions)
      if (!isVisible(q, out, known)) {
        hidden.add(q.id);
        delete out[q.id];
      }
  return { answers: out, hidden };
}

/** Where a section leads given the answers: a section id, "submit", or null for "end of form". */
export function nextTarget(sections: Section[], index: number, answers: Answers): string | null {
  const section = sections[index];
  let target = "";
  for (const q of section.questions) {
    const a = answers[q.id];
    if ((q.type === "multiple_choice" || q.type === "dropdown") && typeof a === "string" && q.logic.routes?.[a]) {
      target = q.logic.routes[a];
    }
  }
  target = target || section.go_to || "";
  if (target === "submit") return "submit";
  if (target === "") return index + 1 < sections.length ? sections[index + 1].id : "submit";
  return sections.some((s) => s.id === target) ? target : "submit";
}

/** Sections on the respondent's path (same walk as the server). */
export function pathOf(sections: Section[], answers: Answers): string[] {
  const out: string[] = [];
  let current: string | null = sections[0]?.id ?? null;
  while (current && current !== "submit" && !out.includes(current)) {
    out.push(current);
    const index = sections.findIndex((s) => s.id === current);
    current = nextTarget(sections, index, answers);
  }
  return out;
}

/** Deterministic shuffle (so a re-render does not reorder questions under the respondent). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    const j = Math.abs(h) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const ACCEPT: Record<FileKind, string> = {
  document: ".pdf,.doc,.docx,.odt,.rtf,.txt",
  spreadsheet: ".xls,.xlsx,.ods,.csv",
  presentation: ".ppt,.pptx,.odp",
  pdf: ".pdf",
  image: ".png,.jpg,.jpeg,.gif,.webp",
};

export function acceptFor(types?: FileKind[]) {
  const kinds = types?.length ? types : (Object.keys(ACCEPT) as FileKind[]);
  return [...new Set(kinds.flatMap((k) => ACCEPT[k].split(",")))].join(",");
}

/** Builder: problems that would stop publishing or confuse respondents, by question id. */
export function builderProblems(sections: Section[], t: FormsText): Record<string, string> {
  const out: Record<string, string> = {};
  const before = new Map<string, Question>(); // questions placed above the current one
  for (const s of sections)
    for (const q of s.questions) {
      const rule = q.logic.show_if;
      if (rule) {
        const src = before.get(rule.question);
        const stale =
          !src ||
          !CONDITION_SOURCES.includes(src.type) ||
          (["multiple_choice", "checkboxes", "dropdown"].includes(src.type) && !src.options.choices?.some((c) => c.id === rule.value)) ||
          !rule.value.trim();
        if (stale) out[q.id] = t.builder.problems.showIf;
      }
      before.set(q.id, q);
      for (const key of ["choices", "rows", "columns"] as const) {
        const items = q.options[key];
        if (!items) continue;
        if (items.some((i) => !i.label.trim())) out[q.id] = t.builder.problems.blankOption;
        const labels = items.map((i) => i.label.trim().toLowerCase());
        if (new Set(labels).size !== labels.length) out[q.id] = t.builder.problems.duplicateOption;
      }
      if (q.validation.kind === "regex") {
        try {
          new RegExp(q.validation.pattern ?? "", "u");
          if (!q.validation.pattern) out[q.id] = t.builder.problems.pattern;
        } catch {
          out[q.id] = t.builder.problems.pattern;
        }
      }
      const { min, max } = q.validation;
      if (min !== undefined && max !== undefined && min > max) out[q.id] = t.builder.problems.range;
    }
  return out;
}
