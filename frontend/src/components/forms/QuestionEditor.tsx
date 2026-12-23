"use client";

import { useId, useRef } from "react";
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, CopyIcon, GripIcon, PlusIcon, TrashIcon } from "@/components/icons";
import {
  CHOICE_TYPES,
  CONDITION_SOURCES,
  FILE_KINDS,
  QUESTION_TYPES,
  ROUTABLE_TYPES,
  type Item,
  type Question,
  type QuestionType,
  type Section,
  type ShowIf,
  type ValidationKind,
} from "@/lib/forms-api";
import { keepLogic, retype, shortId } from "@/lib/forms-logic";
import type { FormsText } from "@/lib/forms-text";
import { QuestionField } from "./QuestionField";
import { IconButton, Switch, fieldBase, fieldClass } from "./parts";

export interface QuestionActions {
  onChange: (q: Question) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: -1 | 1) => void;
  onActivate: () => void;
}

export function QuestionEditor({
  q,
  t,
  active,
  readOnly,
  problem,
  sections,
  canMoveUp,
  canMoveDown,
  actions,
  dragHandleProps,
}: {
  q: Question;
  t: FormsText;
  active: boolean;
  readOnly: boolean;
  problem?: string;
  sections: Section[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  actions: QuestionActions;
  dragHandleProps?: React.HTMLAttributes<HTMLElement> & { draggable?: boolean };
}) {
  const id = useId();
  const set = (patch: Partial<Question>) => actions.onChange({ ...q, ...patch });

  if (!active || readOnly) {
    return (
      <div
        role={readOnly ? undefined : "button"}
        tabIndex={readOnly ? undefined : 0}
        onClick={readOnly ? undefined : actions.onActivate}
        onKeyDown={(e) => {
          if (!readOnly && (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
            e.preventDefault();
            actions.onActivate();
          }
        }}
        aria-label={readOnly ? undefined : `${t.builder.question}: ${q.label || t.common.untitledQuestion}`}
        className={`group relative rounded-xl transition-shadow ${readOnly ? "" : "cursor-pointer hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"} ${problem ? "ring-2 ring-red-300" : ""}`}
      >
        {!readOnly && (
          <span
            {...dragHandleProps}
            aria-hidden
            className="absolute inset-x-0 top-0 z-10 mx-auto flex h-5 w-16 cursor-grab items-center justify-center text-muted opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
          >
            <GripIcon className="size-4 rotate-90" />
          </span>
        )}
        <div className="pointer-events-none">
          <QuestionField q={q} value={undefined} onChange={() => {}} t={t} disabled />
        </div>
        {problem && <p className="px-5 pb-3 text-sm text-red-700">{problem}</p>}
      </div>
    );
  }

  const isChoice = CHOICE_TYPES.includes(q.type);
  const routable = ROUTABLE_TYPES.includes(q.type) && sections.length > 1;
  const routing = !!q.logic.routes;
  const hasValidation = q.type === "short_text" || q.type === "paragraph" || q.type === "checkboxes";
  // Questions above this one that a visibility rule can look at.
  const all = sections.flatMap((s) => s.questions);
  const sources = all.slice(0, all.findIndex((x) => x.id === q.id)).filter((x) => CONDITION_SOURCES.includes(x.type));
  const showIf = q.logic.show_if;

  return (
    <div className="relative rounded-xl border border-line bg-white shadow-lift" data-question-editor={q.id}>
      <div className="absolute inset-y-0 start-0 w-1.5 rounded-s-xl bg-accent" aria-hidden />
      <span {...dragHandleProps} aria-hidden className="mx-auto flex h-5 w-16 cursor-grab items-center justify-center pt-1 text-muted active:cursor-grabbing">
        <GripIcon className="size-4 rotate-90" />
      </span>
      <div className="space-y-4 px-5 pb-4 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor={`${id}-label`} className="sr-only">
            {t.builder.question}
          </label>
          <textarea
            id={`${id}-label`}
            dir="auto"
            rows={1}
            autoFocus
            value={q.label}
            onChange={(e) => set({ label: e.target.value })}
            placeholder={t.builder.question}
            maxLength={500}
            className="field-sizing-content min-h-12 flex-1 resize-none rounded-lg border-0 border-b-2 border-line bg-soft/60 px-3 py-3 text-[16px] outline-none focus:border-accent"
          />
          <label className="sm:w-56">
            <span className="sr-only">{t.builder.questionType}</span>
            <select value={q.type} onChange={(e) => actions.onChange(retype(q, e.target.value as QuestionType, t))} className={`${fieldClass} h-12`}>
              {QUESTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.types[type]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="sr-only">{t.builder.helpText}</span>
          <input
            dir="auto"
            value={q.help_text}
            onChange={(e) => set({ help_text: e.target.value })}
            placeholder={t.builder.helpText}
            maxLength={2000}
            className="w-full border-b border-transparent bg-transparent px-1 py-1.5 text-sm text-muted outline-none hover:border-line focus:border-accent"
          />
        </label>

        {isChoice && (
          <ItemsEditor
            items={q.options.choices ?? []}
            marker={q.type === "checkboxes" ? "box" : q.type === "dropdown" ? "number" : "circle"}
            t={t}
            addLabel={t.builder.addOption}
            newLabel={t.builder.optionN}
            onChange={(choices) => {
              const ids = new Set(choices.map((c) => c.id));
              const routes = q.logic.routes ? Object.fromEntries(Object.entries(q.logic.routes).filter(([k]) => ids.has(k))) : undefined;
              set({ options: { ...q.options, choices }, logic: keepLogic(q.logic, routes) });
            }}
            route={
              routing
                ? {
                    sections,
                    value: (cid) => q.logic.routes?.[cid] ?? "",
                    onChange: (cid, target) => {
                      const routes = { ...(q.logic.routes ?? {}) };
                      if (target) routes[cid] = target;
                      else delete routes[cid];
                      set({ logic: keepLogic(q.logic, routes) });
                    },
                  }
                : undefined
            }
          />
        )}

        {q.type === "linear_scale" && <ScaleEditor q={q} t={t} set={set} />}

        {q.type === "grid" && (
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium">{t.builder.rows}</p>
              <ItemsEditor items={q.options.rows ?? []} marker="number" t={t} addLabel={t.builder.addRow} newLabel={t.builder.rowN} onChange={(rows) => set({ options: { ...q.options, rows } })} max={30} />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium">{t.builder.columns}</p>
              <ItemsEditor
                items={q.options.columns ?? []}
                marker={q.options.multiple ? "box" : "circle"}
                t={t}
                addLabel={t.builder.addColumn}
                newLabel={t.builder.columnN}
                onChange={(columns) => set({ options: { ...q.options, columns } })}
                max={30}
              />
            </div>
            <div className="sm:col-span-2">
              <Switch checked={!!q.options.multiple} onChange={(multiple) => set({ options: { ...q.options, multiple } })} label={t.builder.multiplePerRow} />
            </div>
          </div>
        )}

        {q.type === "file_upload" && <FileOptionsEditor q={q} t={t} set={set} />}

        {(q.type === "short_text" || q.type === "paragraph") && (
          <p className="border-b border-dotted border-line pb-2 text-sm text-muted">
            {q.type === "short_text" ? t.builder.shortPreview : t.builder.paragraphPreview}
          </p>
        )}
        {q.type === "gps" && <p className="border-b border-dotted border-line pb-2 text-sm text-muted">{t.builder.gpsPreview}</p>}

        {showIf && <VisibilityEditor rule={showIf} sources={sources} t={t} onChange={(show_if) => set({ logic: { ...q.logic, show_if } })} />}

        {(q.type === "date" || q.type === "time") && (
          <p className="text-sm text-muted" dir="ltr">
            {q.type === "date" ? "YYYY-MM-DD" : "HH:MM"}
          </p>
        )}

        {hasValidation && q.validation.kind !== undefined || (q.type === "checkboxes" && (q.validation.min !== undefined || q.validation.max !== undefined)) ? (
          <ValidationEditor q={q} t={t} set={set} />
        ) : null}

        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-1 border-t border-line pt-3">
          {hasValidation && (
            <label className="me-auto flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={q.validation.kind !== undefined || q.validation.min !== undefined || q.validation.max !== undefined}
                onChange={(e) =>
                  set({
                    validation: e.target.checked ? (q.type === "checkboxes" ? { min: 1 } : { kind: q.type === "paragraph" ? "length" : "number" }) : {},
                  })
                }
              />
              {t.builder.validation}
            </label>
          )}
          {routable && (
            <label className={`flex items-center gap-2 text-sm text-muted ${hasValidation ? "" : "me-auto"}`}>
              <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={routing} onChange={(e) => set({ logic: keepLogic(q.logic, e.target.checked ? {} : undefined) })} />
              {t.builder.goToByAnswer}
            </label>
          )}
          <label
            className={`flex items-center gap-2 text-sm text-muted ${hasValidation || routable ? "" : "me-auto"} ${sources.length || showIf ? "" : "opacity-60"}`}
            title={sources.length || showIf ? undefined : t.builder.showIfNone}
          >
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={!!showIf}
              disabled={!sources.length && !showIf}
              onChange={(e) => {
                const { show_if: _drop, ...rest } = q.logic;
                void _drop;
                set({ logic: e.target.checked && sources[0] ? { ...rest, show_if: firstRule(sources[sources.length - 1]) } : rest });
              }}
            />
            {t.builder.showIf}
          </label>
          <IconButton label={t.builder.moveUp} onClick={() => actions.onMove(-1)} disabled={!canMoveUp}>
            <ChevronUpIcon className="size-[18px]" />
          </IconButton>
          <IconButton label={t.builder.moveDown} onClick={() => actions.onMove(1)} disabled={!canMoveDown}>
            <ChevronDownIcon className="size-[18px]" />
          </IconButton>
          <IconButton label={t.builder.duplicate} onClick={actions.onDuplicate}>
            <CopyIcon className="size-[18px]" />
          </IconButton>
          <IconButton label={t.builder.deleteQuestion} onClick={actions.onDelete}>
            <TrashIcon className="size-[18px]" />
          </IconButton>
          <span className="mx-2 h-6 w-px bg-line" aria-hidden />
          <div className="w-32">
            <Switch checked={q.required} onChange={(required) => set({ required })} label={t.builder.required} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** A rule for a question: the first sensible value of the question it looks at. */
function firstRule(src: Question): ShowIf {
  const choice = src.options.choices?.[0]?.id;
  const value = choice ?? (src.type === "linear_scale" ? String(src.options.min ?? 1) : "");
  return { question: src.id, op: src.type === "checkboxes" ? "includes" : "equals", value };
}

/** "Show this question only if <question> <equals | is not | includes> <value>". */
function VisibilityEditor({ rule, sources, t, onChange }: { rule: ShowIf; sources: Question[]; t: FormsText; onChange: (r: ShowIf) => void }) {
  const b = t.builder;
  const src = sources.find((x) => x.id === rule.question);
  const choices = src?.options.choices;
  const scale =
    src?.type === "linear_scale"
      ? Array.from({ length: (src.options.max ?? 5) - (src.options.min ?? 1) + 1 }, (_, i) => String((src.options.min ?? 1) + i))
      : null;
  const ops: ShowIf["op"][] = src?.type === "checkboxes" ? ["includes", "not_equals"] : choices || scale ? ["equals", "not_equals"] : ["equals", "not_equals", "includes"];
  return (
    <div className="rounded-lg border border-dashed border-line bg-soft/50 p-3 text-sm">
      <p className="mb-2 font-medium">{b.showIfTitle}</p>
      {!src && <p className="mb-2 text-red-700">{b.problems.showIf}</p>}
      <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)]">
        <label>
          <span className="sr-only">{b.showIfQuestion}</span>
          <select
            value={src ? rule.question : ""}
            onChange={(e) => {
              const next = sources.find((x) => x.id === e.target.value);
              if (next) onChange(firstRule(next));
            }}
            className={fieldClass}
          >
            {!src && <option value="">—</option>}
            {sources.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label || t.common.untitledQuestion}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">{b.showIfOp}</span>
          <select value={rule.op} onChange={(e) => onChange({ ...rule, op: e.target.value as ShowIf["op"] })} className={fieldClass}>
            {ops.map((op) => (
              <option key={op} value={op}>
                {b.ops[op]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">{b.showIfValue}</span>
          {choices || scale ? (
            <select value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })} className={fieldClass}>
              {(choices ?? scale!.map((v) => ({ id: v, label: v }))).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              dir="auto"
              value={rule.value}
              maxLength={300}
              onChange={(e) => onChange({ ...rule, value: e.target.value })}
              placeholder={b.showIfValue}
              className={fieldClass}
            />
          )}
        </label>
      </div>
      <p className="mt-2 text-xs text-muted">{b.showIfHint}</p>
    </div>
  );
}

function ItemsEditor({
  items,
  marker,
  t,
  addLabel,
  newLabel,
  onChange,
  route,
  max = 200,
}: {
  items: Item[];
  marker: "circle" | "box" | "number";
  t: FormsText;
  addLabel: string;
  newLabel: (n: number) => string;
  onChange: (items: Item[]) => void;
  route?: { sections: Section[]; value: (id: string) => string; onChange: (id: string, target: string) => void };
  max?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inputsOf = () => box.current?.querySelectorAll<HTMLInputElement>("[data-item-input]") ?? [];
  function focusLast() {
    requestAnimationFrame(() => {
      const inputs = inputsOf();
      inputs[inputs.length - 1]?.focus();
    });
  }
  function add() {
    onChange([...items, { id: shortId(), label: newLabel(items.length + 1) }]);
    focusLast();
  }
  const labels = items.map((i) => i.label.trim().toLowerCase());
  return (
    <div ref={box} className="space-y-1.5">
      {items.map((item, i) => {
        const dupe = item.label.trim() && labels.indexOf(item.label.trim().toLowerCase()) !== i;
        const blank = !item.label.trim();
        return (
          <div key={item.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <span aria-hidden className="grid w-5 shrink-0 place-items-center text-sm text-muted">
              {marker === "number" ? (
                `${i + 1}.`
              ) : (
                <span className={`block size-4 border-2 border-line ${marker === "circle" ? "rounded-full" : "rounded"}`} />
              )}
            </span>
            <input
              data-item-input
              dir="auto"
              value={item.label}
              aria-label={`${addLabel.replace(/^\S+\s/, "")} ${i + 1}`}
              aria-invalid={dupe || blank || undefined}
              maxLength={300}
              onChange={(e) => onChange(items.map((x) => (x.id === item.id ? { ...x, label: e.target.value } : x)))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && items.length < max) {
                  e.preventDefault();
                  const next = [...items];
                  next.splice(i + 1, 0, { id: shortId(), label: newLabel(items.length + 1) });
                  onChange(next);
                  requestAnimationFrame(() => inputsOf()[i + 1]?.select());
                }
              }}
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 border-b border-transparent bg-transparent px-1 py-1.5 text-[15px] outline-none hover:border-line focus:border-accent aria-[invalid=true]:border-red-400"
            />
            {route && (
              <label className="w-full ps-7 sm:w-56 sm:ps-0">
                <span className="sr-only">{t.builder.routeFor}</span>
                <select value={route.value(item.id)} onChange={(e) => route.onChange(item.id, e.target.value)} className={`${fieldClass} py-1.5`}>
                  <option value="">{t.builder.routeNone}</option>
                  {route.sections.map((s, si) => (
                    <option key={s.id} value={s.id}>
                      {t.builder.goTo(si + 1, s.title)}
                    </option>
                  ))}
                  <option value="submit">{t.builder.submitForm}</option>
                </select>
              </label>
            )}
            {items.length > 1 && (
              <IconButton label={`${t.builder.remove}: ${item.label}`} onClick={() => onChange(items.filter((x) => x.id !== item.id))}>
                <CloseIcon className="size-4" />
              </IconButton>
            )}
          </div>
        );
      })}
      {items.length < max && (
        <button type="button" onClick={add} className="ms-7 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-accent hover:bg-soft">
          <PlusIcon className="size-4" />
          {addLabel}
        </button>
      )}
    </div>
  );
}

function ScaleEditor({ q, t, set }: { q: Question; t: FormsText; set: (p: Partial<Question>) => void }) {
  const o = q.options;
  const lo = o.min ?? 1;
  const hi = o.max ?? 5;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          {t.builder.scaleFrom}
          <select value={lo} onChange={(e) => set({ options: { ...o, min: Number(e.target.value) } })} className={`${fieldBase} w-20`}>
            {[0, 1].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t.builder.scaleTo}
          <select value={hi} onChange={(e) => set({ options: { ...o, max: Number(e.target.value) } })} className={`${fieldBase} w-20`}>
            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      {(["min_label", "max_label"] as const).map((key) => (
        <label key={key} className="flex items-center gap-3 text-sm">
          <span className="w-6 text-muted">{key === "min_label" ? lo : hi}</span>
          <input
            dir="auto"
            value={o[key] ?? ""}
            maxLength={100}
            onChange={(e) => set({ options: { ...o, [key]: e.target.value } })}
            placeholder={t.builder.scaleLabel}
            className={`${fieldClass} max-w-xs`}
          />
        </label>
      ))}
    </div>
  );
}

function FileOptionsEditor({ q, t, set }: { q: Question; t: FormsText; set: (p: Partial<Question>) => void }) {
  const o = q.options;
  const types = o.types ?? [];
  return (
    <div className="space-y-4 text-sm">
      <fieldset>
        <legend className="mb-2 font-medium">{t.builder.fileTypes}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {FILE_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={types.includes(k)}
                onChange={(e) => set({ options: { ...o, types: e.target.checked ? [...types, k] : types.filter((x) => x !== k) } })}
              />
              {t.builder.kinds[k]}
            </label>
          ))}
        </div>
        {!types.length && <p className="mt-1.5 text-muted">{t.builder.anyType}</p>}
      </fieldset>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          {t.builder.maxFiles}
          <select value={o.max_files ?? 1} onChange={(e) => set({ options: { ...o, max_files: Number(e.target.value) } })} className={`${fieldBase} w-20`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t.builder.maxSize}
          <select value={o.max_size_mb ?? 10} onChange={(e) => set({ options: { ...o, max_size_mb: Number(e.target.value) } })} className={`${fieldBase} w-28`}>
            {[1, 2, 5, 10].map((n) => (
              <option key={n} value={n}>
                {t.builder.mb(n)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

const numberOrUndefined = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Number(s));

function ValidationEditor({ q, t, set }: { q: Question; t: FormsText; set: (p: Partial<Question>) => void }) {
  const v = q.validation;
  const update = (patch: Partial<Question["validation"]>) => {
    const next = { ...v, ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined || next[k] === "") delete next[k];
    set({ validation: next });
  };
  const kinds: ValidationKind[] = q.type === "short_text" ? ["number", "length", "regex", "email", "url"] : ["length", "regex"];
  const numberInput = (key: "min" | "max", label: string, integer: boolean) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <input
        type="number"
        dir="ltr"
        step={integer ? 1 : "any"}
        min={integer ? 0 : undefined}
        value={v[key] ?? ""}
        onChange={(e) => update({ [key]: numberOrUndefined(e.target.value) })}
        className={`${fieldBase} w-24`}
      />
    </label>
  );

  return (
    <div className="space-y-3 rounded-lg bg-soft/50 p-3">
      {q.type === "checkboxes" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">{t.builder.selectLimits}</span>
          {numberInput("min", t.builder.min, true)}
          {numberInput("max", t.builder.max, true)}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm">
              <span className="sr-only">{t.builder.validation}</span>
              <select
                value={v.kind ?? ""}
                onChange={(e) => set({ validation: e.target.value ? { kind: e.target.value as ValidationKind, message: v.message } : {} })}
                className={`${fieldBase} w-56`}
              >
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {t.builder.validationKinds[k]}
                  </option>
                ))}
              </select>
            </label>
            {(v.kind === "number" || v.kind === "length") && (
              <>
                {numberInput("min", t.builder.min, v.kind === "length")}
                {numberInput("max", t.builder.max, v.kind === "length")}
              </>
            )}
            {v.kind === "number" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={!!v.integer} onChange={(e) => update({ integer: e.target.checked || undefined })} />
                {t.builder.integer}
              </label>
            )}
          </div>
          {v.kind === "regex" && (
            <label className="block text-sm">
              <span className="mb-1 block text-muted">{t.builder.pattern}</span>
              <input dir="ltr" value={v.pattern ?? ""} maxLength={200} onChange={(e) => update({ pattern: e.target.value })} className={`${fieldClass} font-mono`} />
              <span className="mt-1 block text-xs text-muted">{t.builder.patternHint}</span>
            </label>
          )}
        </>
      )}
      <label className="block text-sm">
        <span className="sr-only">{t.builder.customError}</span>
        <input dir="auto" value={v.message ?? ""} maxLength={300} onChange={(e) => update({ message: e.target.value })} placeholder={t.builder.customError} className={fieldClass} />
      </label>
    </div>
  );
}
