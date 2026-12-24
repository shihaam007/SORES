"use client";

import { useRef, useState } from "react";
import { ImageIcon, PaletteIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { ErrorNote } from "@/components/ui";
import {
  assetUrl,
  patchForm,
  removeThemeImage,
  uploadThemeImage,
  type FormDetail,
  type Question,
  type Section,
} from "@/lib/forms-api";
import { duplicateQuestion, newQuestion, newSection } from "@/lib/forms-logic";
import type { FormsText } from "@/lib/forms-text";
import { accentStyle } from "./FormRenderer";
import { CoverPicker, FormCover } from "./covers";
import { ImportDialog } from "./ImportDialog";
import { QuestionEditor } from "./QuestionEditor";
import { IconButton, fieldBase } from "./parts";

export interface Doc {
  title: string;
  description: string;
  sections: Section[];
}

const SWATCHES = ["#1a49e0", "#0f766e", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#ca8a04", "#334155"];

export function Builder({
  form,
  doc,
  setDoc,
  onForm,
  readOnly,
  problems,
  t,
}: {
  form: FormDetail;
  doc: Doc;
  setDoc: (fn: (d: Doc) => Doc) => void;
  onForm: (f: FormDetail) => void;
  readOnly: boolean;
  problems: Record<string, string>;
  t: FormsText;
}) {
  const [active, setActive] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const [dropAt, setDropAt] = useState<{ section: string; index: number } | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const hasResponses = form.response_count + form.held_count > 0;
  const sections = doc.sections;

  const updateSection = (sid: string, fn: (s: Section) => Section) =>
    setDoc((d) => ({ ...d, sections: d.sections.map((s) => (s.id === sid ? fn(s) : s)) }));

  const where = (qid: string) => {
    for (let si = 0; si < sections.length; si++) {
      const qi = sections[si].questions.findIndex((q) => q.id === qid);
      if (qi >= 0) return { si, qi };
    }
    return null;
  };

  function moveTo(qid: string, targetSection: string, targetIndex: number) {
    setDoc((d) => {
      let moving: Question | undefined;
      let fromSection = "";
      let fromIndex = -1;
      const stripped = d.sections.map((s) => {
        const i = s.questions.findIndex((q) => q.id === qid);
        if (i < 0) return s;
        moving = s.questions[i];
        fromSection = s.id;
        fromIndex = i;
        return { ...s, questions: s.questions.filter((q) => q.id !== qid) };
      });
      if (!moving) return d;
      const index = fromSection === targetSection && fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
      return {
        ...d,
        sections: stripped.map((s) => {
          if (s.id !== targetSection) return s;
          const qs = [...s.questions];
          qs.splice(Math.max(0, Math.min(index, qs.length)), 0, moving!);
          return { ...s, questions: qs };
        }),
      };
    });
  }

  /** Up/down by one place; at a section edge the question moves into the neighbouring section. */
  function step(qid: string, delta: -1 | 1) {
    const pos = where(qid);
    if (!pos) return;
    const { si, qi } = pos;
    const n = sections[si].questions.length;
    if (delta === -1 && qi > 0) moveTo(qid, sections[si].id, qi - 1);
    else if (delta === 1 && qi < n - 1) moveTo(qid, sections[si].id, qi + 2);
    else if (delta === -1 && si > 0) moveTo(qid, sections[si - 1].id, sections[si - 1].questions.length);
    else if (delta === 1 && si < sections.length - 1) moveTo(qid, sections[si + 1].id, 0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-question-editor="${qid}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  function addQuestion(sectionId?: string) {
    const q = newQuestion("multiple_choice", t);
    const pos = active ? where(active) : null;
    setDoc((d) => {
      const target = sectionId ?? (pos ? d.sections[pos.si].id : d.sections[d.sections.length - 1].id);
      return {
        ...d,
        sections: d.sections.map((s) => {
          if (s.id !== target) return s;
          const qs = [...s.questions];
          const at = !sectionId && pos && d.sections[pos.si].id === target ? pos.qi + 1 : qs.length;
          qs.splice(at, 0, q);
          return { ...s, questions: qs };
        }),
      };
    });
    setActive(q.id);
  }

  /** Imported questions go after a section's questions, or replace every question (one section kept). */
  function applyImport(qs: Question[], mode: "append" | "replace", sectionId: string) {
    if (!qs.length) return;
    setDoc((d) => {
      if (mode === "replace") return { ...d, sections: [{ ...d.sections[0], go_to: "", questions: qs }] };
      const target = d.sections.some((s) => s.id === sectionId) ? sectionId : d.sections[d.sections.length - 1].id;
      return { ...d, sections: d.sections.map((s) => (s.id === target ? { ...s, questions: [...s.questions, ...qs] } : s)) };
    });
    setActive(qs[0].id);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-question-editor="${qs[0].id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }

  function addSection() {
    const s = newSection();
    const pos = active ? where(active) : null;
    setDoc((d) => {
      const next = [...d.sections];
      if (pos) {
        // Questions after the active one move into the new section (like Google Forms).
        const cur = next[pos.si];
        s.questions = cur.questions.slice(pos.qi + 1);
        next[pos.si] = { ...cur, questions: cur.questions.slice(0, pos.qi + 1) };
        next.splice(pos.si + 1, 0, s);
      } else next.push(s);
      return { ...d, sections: next };
    });
    setActive(null);
    requestAnimationFrame(() => document.getElementById(`section-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function deleteSection(sid: string) {
    const s = sections.find((x) => x.id === sid);
    if (!s || sections.length < 2) return;
    if (s.questions.length && !window.confirm(hasResponses ? t.builder.deleteWithAnswers : t.builder.deleteSectionConfirm)) return;
    setDoc((d) => ({
      ...d,
      sections: d.sections
        .filter((x) => x.id !== sid)
        .map((x) => ({
          ...x,
          go_to: x.go_to === sid ? "" : x.go_to,
          questions: x.questions.map((q) =>
            q.logic.routes ? { ...q, logic: { routes: Object.fromEntries(Object.entries(q.logic.routes).filter(([, v]) => v !== sid)) } } : q,
          ),
        })),
    }));
  }

  function deleteQuestion(qid: string) {
    if (hasResponses && !window.confirm(t.builder.deleteWithAnswers)) return;
    setDoc((d) => ({ ...d, sections: d.sections.map((s) => ({ ...s, questions: s.questions.filter((q) => q.id !== qid) })) }));
    setActive(null);
  }

  function duplicate(q: Question) {
    const copy = duplicateQuestion(q);
    const pos = where(q.id);
    if (!pos) return;
    setDoc((d) => ({
      ...d,
      sections: d.sections.map((s, si) => {
        if (si !== pos.si) return s;
        const qs = [...s.questions];
        qs.splice(pos.qi + 1, 0, copy);
        return { ...s, questions: qs };
      }),
    }));
    setActive(copy.id);
  }

  const total = sections.reduce((n, s) => n + s.questions.length, 0);
  let flatIndex = -1;

  return (
    <div className={`mx-auto max-w-[780px] space-y-4 ${readOnly ? "" : "pb-8"}`} style={accentStyle(form.settings.theme.accent)}>
      {!readOnly && <ThemeCard form={form} onForm={onForm} t={t} onCover={() => setCoverOpen(true)} />}
      {!readOnly && <CoverPicker open={coverOpen} onClose={() => setCoverOpen(false)} form={form} onForm={onForm} t={t} />}

      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-soft">
        {form.theme.banner_url || form.theme.cover ? (
          <div className="group relative">
            <FormCover theme={form.theme} />
            {!readOnly && (
              <button
                type="button"
                onClick={() => setCoverOpen(true)}
                className="absolute end-2 bottom-2 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-medium sm:end-3 sm:bottom-3 sm:px-3 sm:py-1.5 sm:text-sm text-primary shadow-soft backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
              >
                <ImageIcon className="size-4 text-accent" />
                {t.cover.change}
              </button>
            )}
          </div>
        ) : (
          !readOnly && (
            <button
              type="button"
              onClick={() => setCoverOpen(true)}
              className="flex w-full items-center justify-center gap-2 border-b border-dashed border-line bg-soft/40 py-3 text-sm font-medium text-muted transition hover:bg-tint hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-hover"
            >
              <ImageIcon className="size-4" />
              {t.cover.add}
            </button>
          )
        )}
        <div className="h-2.5 bg-[var(--form-accent)]" />
        <div className="space-y-2 p-5 sm:p-6">
          <label className="block">
            <span className="sr-only">{t.builder.formTitle}</span>
            <input
              dir="auto"
              value={doc.title}
              readOnly={readOnly}
              maxLength={200}
              onChange={(e) => setDoc((d) => ({ ...d, title: e.target.value }))}
              placeholder={t.builder.formTitle}
              aria-invalid={!doc.title.trim() || undefined}
              className="w-full border-b-2 border-transparent bg-transparent py-1 font-display text-[28px] outline-none hover:border-line focus:border-accent aria-[invalid=true]:border-red-300"
            />
          </label>
          <label className="block">
            <span className="sr-only">{t.builder.formDescription}</span>
            <textarea
              dir="auto"
              rows={1}
              value={doc.description}
              readOnly={readOnly}
              maxLength={5000}
              onChange={(e) => setDoc((d) => ({ ...d, description: e.target.value }))}
              placeholder={t.builder.formDescription}
              className="field-sizing-content w-full resize-none border-b border-transparent bg-transparent py-1 text-muted outline-none hover:border-line focus:border-accent"
            />
          </label>
        </div>
      </div>

      {sections.map((s, si) => (
        <section key={s.id} id={`section-${s.id}`} aria-label={t.builder.section(si + 1, sections.length)} className="scroll-mt-28 space-y-3">
          {sections.length > 1 && (
            <div className="pt-2">
              <span className="inline-block rounded-t-lg bg-[var(--form-accent)] px-3 py-1 text-xs font-medium text-white">
                {t.builder.section(si + 1, sections.length)}
              </span>
              <div className="rounded-xl rounded-ss-none border border-line bg-white p-5 shadow-soft">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      dir="auto"
                      value={s.title}
                      readOnly={readOnly}
                      maxLength={300}
                      aria-label={t.builder.sectionTitle}
                      onChange={(e) => updateSection(s.id, (x) => ({ ...x, title: e.target.value }))}
                      placeholder={t.builder.sectionTitle}
                      className="w-full border-b border-transparent bg-transparent py-1 font-display text-xl outline-none hover:border-line focus:border-accent"
                    />
                    <textarea
                      dir="auto"
                      rows={1}
                      value={s.description}
                      readOnly={readOnly}
                      maxLength={5000}
                      aria-label={t.builder.sectionDescription}
                      onChange={(e) => updateSection(s.id, (x) => ({ ...x, description: e.target.value }))}
                      placeholder={t.builder.sectionDescription}
                      className="field-sizing-content w-full resize-none border-b border-transparent bg-transparent py-1 text-sm text-muted outline-none hover:border-line focus:border-accent"
                    />
                  </div>
                  {!readOnly && (
                    <IconButton label={t.builder.deleteSection} onClick={() => deleteSection(s.id)}>
                      <TrashIcon className="size-[18px]" />
                    </IconButton>
                  )}
                </div>
              </div>
            </div>
          )}

          <div
            className="space-y-3"
            onDragOver={(e) => {
              if (!dragging.current || s.questions.length) return;
              e.preventDefault();
              setDropAt({ section: s.id, index: 0 });
            }}
            onDrop={(e) => {
              if (!dragging.current || s.questions.length) return;
              e.preventDefault();
              moveTo(dragging.current, s.id, 0);
              dragging.current = null;
              setDropAt(null);
            }}
          >
            {s.questions.length === 0 && (
              <p className={`rounded-xl border border-dashed p-6 text-center text-sm text-muted ${dropAt?.section === s.id ? "border-accent bg-tint" : "border-line"}`}>
                {si === 0 && sections.length === 1 ? t.builder.addFirst : t.builder.emptySection}
              </p>
            )}
            {s.questions.map((q, qi) => {
              flatIndex++;
              const indicator = dropAt && dropAt.section === s.id && dropAt.index === qi;
              const after = dropAt && dropAt.section === s.id && dropAt.index === qi + 1 && qi === s.questions.length - 1;
              return (
                <div
                  key={q.id}
                  onDragOver={(e) => {
                    if (!dragging.current) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    const index = e.clientY < r.top + r.height / 2 ? qi : qi + 1;
                    if (dropAt?.section !== s.id || dropAt.index !== index) setDropAt({ section: s.id, index });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragging.current && dropAt) moveTo(dragging.current, dropAt.section, dropAt.index);
                    dragging.current = null;
                    setDropAt(null);
                  }}
                  className="relative"
                >
                  {indicator && <div aria-hidden className="absolute -top-2 inset-x-2 h-1 rounded-full bg-accent" />}
                  <QuestionEditor
                    q={q}
                    t={t}
                    active={active === q.id}
                    readOnly={readOnly}
                    problem={problems[q.id]}
                    sections={sections}
                    canMoveUp={flatIndex > 0}
                    canMoveDown={flatIndex < total - 1}
                    dragHandleProps={
                      readOnly
                        ? undefined
                        : {
                            draggable: true,
                            onDragStart: (e) => {
                              dragging.current = q.id;
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", q.id);
                              const card = (e.currentTarget as HTMLElement).closest("[data-question-editor]") ?? (e.currentTarget as HTMLElement).parentElement;
                              if (card) e.dataTransfer.setDragImage(card, 24, 12);
                            },
                            onDragEnd: () => {
                              dragging.current = null;
                              setDropAt(null);
                            },
                          }
                    }
                    actions={{
                      onActivate: () => setActive(q.id),
                      onChange: (nq) => updateSection(s.id, (x) => ({ ...x, questions: x.questions.map((y) => (y.id === q.id ? nq : y)) })),
                      onDuplicate: () => duplicate(q),
                      onDelete: () => deleteQuestion(q.id),
                      onMove: (delta) => step(q.id, delta),
                    }}
                  />
                  {after && <div aria-hidden className="absolute -bottom-2 inset-x-2 h-1 rounded-full bg-accent" />}
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => addQuestion(s.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line bg-white/60 px-3 py-2 text-sm font-medium text-accent transition-colors hover:border-accent hover:bg-white"
              >
                <PlusIcon className="size-4" />
                {t.builder.addQuestion}
              </button>
              {sections.length > 1 && (
                <label className="ms-auto flex items-center gap-2 text-sm text-muted">
                  <span className="whitespace-nowrap">{t.builder.afterSection}</span>
                  <select
                    value={s.go_to}
                    onChange={(e) => updateSection(s.id, (x) => ({ ...x, go_to: e.target.value }))}
                    className={`${fieldBase} w-auto max-w-64`}
                  >
                    <option value="">{t.builder.continueNext}</option>
                    {sections.map((o, oi) => (
                      <option key={o.id} value={o.id}>
                        {t.builder.goTo(oi + 1, o.title)}
                      </option>
                    ))}
                    <option value="submit">{t.builder.submitForm}</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </section>
      ))}

      {!readOnly && (
        <div className="sticky bottom-4 z-20 flex justify-center pt-2">
          <div className="flex gap-1 rounded-xl border border-line bg-white p-1.5 shadow-lift">
            <button type="button" onClick={() => addQuestion()} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-soft">
              <PlusIcon className="size-[18px] text-accent" />
              {t.builder.addQuestion}
            </button>
            <button type="button" onClick={addSection} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-soft">
              <span aria-hidden className="grid size-[18px] place-items-center">
                <span className="block h-3 w-4 rounded-sm border-2 border-accent border-t-[5px]" />
              </span>
              {t.builder.addSection}
            </button>
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-primary hover:bg-soft">
              <UploadIcon className="size-[18px] text-accent" />
              {t.importer.button}
            </button>
          </div>
        </div>
      )}
      {!readOnly && importOpen && (
        <ImportDialog
          open
          onClose={() => setImportOpen(false)}
          formId={form.id}
          sections={sections}
          defaultSection={sections[where(active ?? "")?.si ?? sections.length - 1].id}
          canReplace={!hasResponses}
          onApply={applyImport}
          t={t}
        />
      )}
    </div>
  );
}

function ThemeCard({ form, onForm, t, onCover }: { form: FormDetail; onForm: (f: FormDetail) => void; t: FormsText; onCover: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const accent = form.settings.theme.accent;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setAccent(value: string) {
    onForm({ ...form, settings: { ...form.settings, theme: { ...form.settings.theme, accent: value } }, theme: { ...form.theme, accent: value } });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      patchForm(form.id, { settings: { theme: { accent: value } } })
        .then(() => setError(null))
        .catch((e) => setError(e instanceof Error ? e.message : t.common.error));
    }, 400);
  }

  async function image(kind: "logo", file: File | null) {
    setError(null);
    setBusy(kind);
    try {
      onForm(file ? await uploadThemeImage(form.id, kind, file) : await removeThemeImage(form.id, kind));
    } catch (e) {
      setError(e instanceof Error ? e.message : t.common.error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-white shadow-soft">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl px-5 py-3 text-sm font-medium text-primary hover:bg-soft/50"
      >
        <PaletteIcon className="size-[18px] text-accent" />
        {t.theme.title}
        <span aria-hidden className="ms-auto size-4 rounded-full border border-line" style={{ background: accent }} />
      </button>
      {open && (
        <div className="space-y-5 border-t border-line px-5 py-4">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t.theme.accent}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={accent === c}
                  onClick={() => setAccent(c)}
                  className={`size-8 rounded-full ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${accent === c ? "ring-2 ring-primary" : ""}`}
                  style={{ background: c }}
                />
              ))}
              <label className="ms-2 flex items-center gap-2 text-sm text-muted">
                <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line bg-white" />
                <span dir="ltr">{accent}</span>
              </label>
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium">{t.cover.title}</p>
              <div className="grid h-20 place-items-center overflow-hidden rounded-lg border border-dashed border-line bg-soft/40">
                {form.theme.banner_url || form.theme.cover ? <FormCover theme={form.theme} className="h-full" /> : <ImageIcon className="size-6 text-muted" />}
              </div>
              <button type="button" onClick={onCover} className="mt-2 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-soft">
                {form.theme.banner_url || form.theme.cover ? t.cover.change : t.cover.add}
              </button>
            </div>
            {(["logo"] as const).map((kind) => {
              const url = assetUrl(form.theme[`${kind}_url`]);
              return (
                <div key={kind}>
                  <p className="mb-2 text-sm font-medium">{t.theme[kind]}</p>
                  <div className="grid h-20 place-items-center overflow-hidden rounded-lg border border-dashed border-line bg-soft/40">
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- user-uploaded image served by the API
                      <img src={url} alt="" className="h-16 w-auto object-contain" />
                    ) : (
                      <ImageIcon className="size-6 text-muted" />
                    )}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <label className="cursor-pointer rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover">
                      {busy === kind ? t.common.loading : url ? t.theme.replace : t.theme.upload}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.gif,.webp"
                        className="sr-only"
                        disabled={busy !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          e.target.value = "";
                          if (f) image(kind, f);
                        }}
                      />
                    </label>
                    {url && (
                      <button type="button" onClick={() => image(kind, null)} disabled={busy !== null} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-soft">
                        {t.theme.remove}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted">{t.theme.hint}</p>
          <ErrorNote message={error} />
        </div>
      )}
    </div>
  );
}
