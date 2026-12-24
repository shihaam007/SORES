"use client";

import { useRef, useState } from "react";
import { TrashIcon, UploadIcon } from "@/components/icons";
import {
  IMPORT_MAX_BYTES,
  QUESTION_TYPES,
  importQuestions,
  type ImportDraft,
  type ImportResult,
  type Question,
  type QuestionType,
  type Section,
} from "@/lib/forms-api";
import { defaultOptions, newQuestion, shortId } from "@/lib/forms-logic";
import type { FormsText } from "@/lib/forms-text";
import { Dialog, IconButton, fieldClass } from "./parts";

const FORMATS = [
  { key: "pdf", accept: ".pdf" },
  { key: "excel", accept: ".xlsx,.xls" },
  { key: "word", accept: ".docx" },
  { key: "csv", accept: ".csv,.tsv" },
  { key: "txt", accept: ".txt,.xlsx,.csv" },
] as const;
type FormatKey = (typeof FORMATS)[number]["key"];
const ALL_ACCEPT = ".pdf,.xlsx,.xls,.docx,.csv,.tsv,.txt";
const CHOICE: QuestionType[] = ["multiple_choice", "checkboxes", "dropdown"];
// A grid needs rows and columns, which a file does not give: build those in the builder.
const IMPORT_TYPES = QUESTION_TYPES.filter((x) => x !== "grid");

type Row = ImportDraft & { key: string; keep: boolean; choiceText: string };

const toRows = (qs: ImportDraft[]): Row[] => qs.map((q) => ({ ...q, key: shortId(), keep: true, choiceText: q.choices.join("\n") }));
const choicesOf = (r: Row) => r.choiceText.split("\n").map((c) => c.trim()).filter(Boolean);

/** Empty titles, repeated titles (case ignored) and repeated options removed. */
function cleanup(rows: Row[]) {
  const seen = new Set<string>();
  let removed = 0;
  const out: Row[] = [];
  for (const r of rows) {
    const key = r.label.trim().toLowerCase();
    if (!key || seen.has(key)) {
      removed++;
      continue;
    }
    seen.add(key);
    const opts: string[] = [];
    for (const c of choicesOf(r)) if (!opts.some((o) => o.toLowerCase() === c.toLowerCase())) opts.push(c);
    out.push({ ...r, label: r.label.trim(), choiceText: opts.join("\n") });
  }
  return { rows: out, removed };
}

/** A builder question (fresh ids) from a reviewed row. */
function toQuestion(r: Row, t: FormsText): Question {
  const q = newQuestion(r.type, t);
  const choices = choicesOf(r).slice(0, 200);
  const validation =
    r.type === "short_text" ? r.validation : r.type === "paragraph" && ["length", "regex"].includes(r.validation.kind ?? "") ? r.validation : {};
  return {
    ...q,
    label: r.label.trim().slice(0, 500),
    help_text: r.help_text.slice(0, 2000),
    required: r.required,
    validation: validation ?? {},
    options: CHOICE.includes(r.type)
      ? { choices: choices.map((label) => ({ id: shortId(), label: label.slice(0, 300) })) }
      : { ...defaultOptions(r.type, t), ...(r.type === "linear_scale" || r.type === "file_upload" ? r.options : {}) },
  };
}

export function ImportDialog({
  open,
  onClose,
  formId,
  sections,
  defaultSection,
  canReplace,
  onApply,
  t,
}: {
  open: boolean;
  onClose: () => void;
  formId: string;
  sections: Section[];
  defaultSection: string;
  /** False when the form already has responses (replacing would delete their answers). */
  canReplace: boolean;
  onApply: (questions: Question[], mode: "append" | "replace", sectionId: string) => void;
  t: FormsText;
}) {
  const m = t.importer;
  const fileRef = useRef<HTMLInputElement>(null);
  const [accept, setAccept] = useState(ALL_ACCEPT);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Omit<ImportResult, "questions"> | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [target, setTarget] = useState(defaultSection);

  function reset() {
    setBusy(null);
    setError(null);
    setResult(null);
    setRows([]);
    setNote(null);
    setMode("append");
    setTarget(defaultSection);
  }
  function close() {
    reset();
    onClose();
  }

  function pick(key: FormatKey) {
    setAccept(FORMATS.find((f) => f.key === key)!.accept);
    setError(null);
    requestAnimationFrame(() => fileRef.current?.click());
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    if (!ALL_ACCEPT.split(",").includes(ext)) return setError(m.badType);
    if (file.size > IMPORT_MAX_BYTES) return setError(m.tooBig);
    setError(null);
    setBusy(file.name);
    try {
      const { questions, ...rest } = await importQuestions(formId, file);
      setRows(toRows(questions));
      setResult(rest);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setBusy(null);
    }
  }

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const kept = rows.filter((r) => r.keep && r.label.trim());
  const brokenChoice = kept.some((r) => CHOICE.includes(r.type) && !choicesOf(r).length);

  function apply() {
    if (mode === "replace" && !window.confirm(m.replaceConfirm)) return;
    onApply(
      kept.map((r) => toQuestion(r, t)),
      mode,
      target,
    );
    close();
  }

  return (
    <Dialog open={open} onClose={close} title={m.title} wide>
      <input
        ref={fileRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-label={m.title}
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!result ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">{m.intro}</p>
          <div role="group" aria-label={m.pickFormat} className="grid gap-2 sm:grid-cols-2">
            {FORMATS.map((f) => (
              <button
                key={f.key}
                type="button"
                disabled={!!busy}
                onClick={() => pick(f.key)}
                className="flex items-start gap-3 rounded-xl border border-line bg-white p-3.5 text-start transition-colors hover:border-accent hover:bg-soft disabled:opacity-60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-soft text-[11px] font-bold text-primary">{m.formats[f.key].badge}</span>
                <span>
                  <span className="block text-sm font-medium">{m.formats[f.key].name}</span>
                  <span className="block text-xs text-muted">{m.formats[f.key].hint}</span>
                </span>
              </button>
            ))}
          </div>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              upload(e.dataTransfer.files?.[0]);
            }}
            className="flex flex-col items-center gap-1 rounded-xl border-2 border-dashed border-line p-5 text-center text-sm text-muted"
          >
            <UploadIcon className="size-5" />
            {busy ? m.reading(busy) : m.drop}
            <span className="text-xs">{m.limit}</span>
          </div>
          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">{m.found(rows.length, m.sources[result.source])}</p>
          {(result.warnings.length > 0 || result.removed.duplicates + result.removed.empty > 0) && (
            <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {result.removed.duplicates + result.removed.empty > 0 && <li>{m.removed(result.removed.duplicates, result.removed.empty)}</li>}
              {result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => {
                const c = cleanup(rows);
                setRows(c.rows);
                setNote(m.cleaned(c.removed));
              }}
              className="rounded-lg border border-line px-3 py-1.5 font-medium hover:bg-soft"
            >
              {m.cleanup}
            </button>
            <button type="button" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, keep: !rs.every((x) => x.keep) })))} className="rounded-lg px-3 py-1.5 font-medium text-primary hover:bg-soft">
              {rows.every((r) => r.keep) ? m.noneSelected : m.allSelected}
            </button>
            {note && <span className="text-xs text-muted">{note}</span>}
          </div>

          <ol className="max-h-[50vh] space-y-2 overflow-y-auto pe-1">
            {rows.map((r, i) => (
              <li key={r.key} className={`rounded-xl border p-3 ${r.keep ? "border-line bg-white" : "border-dashed border-line bg-soft/60 opacity-70"}`}>
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={r.keep}
                    onChange={(e) => update(r.key, { keep: e.target.checked })}
                    aria-label={m.include(i + 1)}
                    className="mt-3 size-4 shrink-0 accent-[var(--color-accent)]"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
                      <label>
                        <span className="sr-only">{m.questionN(i + 1)}</span>
                        <input dir="auto" value={r.label} maxLength={500} onChange={(e) => update(r.key, { label: e.target.value })} className={fieldClass} />
                      </label>
                      <label>
                        <span className="sr-only">{t.builder.questionType}</span>
                        <select value={r.type} onChange={(e) => update(r.key, { type: e.target.value as QuestionType })} className={fieldClass}>
                          {IMPORT_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {t.types[type]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {CHOICE.includes(r.type) && (
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">{m.options}</span>
                        <textarea
                          dir="auto"
                          rows={Math.min(6, Math.max(2, choicesOf(r).length))}
                          value={r.choiceText}
                          onChange={(e) => update(r.key, { choiceText: e.target.value })}
                          className={`${fieldClass} resize-y`}
                          aria-invalid={!choicesOf(r).length || undefined}
                        />
                        {!choicesOf(r).length && <span className="text-xs text-red-700">{m.needOptions}</span>}
                      </label>
                    )}
                    <label className="inline-flex items-center gap-2 text-xs text-muted">
                      <input type="checkbox" checked={r.required} onChange={(e) => update(r.key, { required: e.target.checked })} className="size-3.5 accent-[var(--color-accent)]" />
                      {t.builder.required}
                    </label>
                  </div>
                  <IconButton label={m.removeRow(i + 1)} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                    <TrashIcon className="size-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ol>

          <fieldset className="space-y-2 rounded-lg border border-line p-3 text-sm">
            <legend className="px-1 font-medium">{m.where}</legend>
            <label className="flex flex-wrap items-center gap-2">
              <input type="radio" name="import-mode" checked={mode === "append"} onChange={() => setMode("append")} className="accent-[var(--color-accent)]" />
              {m.append}
              {sections.length > 1 && (
                <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={mode !== "append"} className={`${fieldClass} w-auto`}>
                  {sections.map((s, si) => (
                    <option key={s.id} value={s.id}>
                      {t.builder.goTo(si + 1, s.title)}
                    </option>
                  ))}
                </select>
              )}
            </label>
            <label className={`flex items-center gap-2 ${canReplace ? "" : "opacity-60"}`}>
              <input type="radio" name="import-mode" checked={mode === "replace"} disabled={!canReplace} onChange={() => setMode("replace")} className="accent-[var(--color-accent)]" />
              {m.replace}
            </label>
            {!canReplace && <p className="text-xs text-muted">{m.replaceLocked}</p>}
          </fieldset>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={reset} className="rounded-lg px-4 py-2 text-sm font-medium text-primary hover:bg-soft">
              {m.another}
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={!kept.length || brokenChoice}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-soft hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {m.apply(kept.length)}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
