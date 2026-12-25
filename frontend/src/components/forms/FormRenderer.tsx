"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fieldErrors, ApiError } from "@/lib/api";
import {
  assetUrl,
  respondentToken,
  storeEditToken,
  submitResponse,
  updateResponse,
  type AnswerValue,
  type FileAnswer,
  type PublicForm,
  type Screening,
  type Section,
  type SubmitResult,
} from "@/lib/forms-api";
import { applyVisibility, checkAnswer, isEmpty, nextTarget, pathOf, seededShuffle, type Answers } from "@/lib/forms-logic";
import { clearDraft, clearScreening, enqueue, isNetworkError, loadDraft, saveDraft, useAutoSync } from "@/lib/forms-offline";
import { OfflineStatus } from "./OfflineStatus";
import type { FormsText } from "@/lib/forms-text";
import { QuestionField } from "./QuestionField";
import { BottomNav, PrintView, RespondentToolbar } from "./RespondentChrome";
import { FormCover } from "./covers";

function omit(errors: Record<string, string>, key: string) {
  const next = { ...errors };
  delete next[key];
  return next;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * What respondents see (the builder keeps everything): sections with no questions are
 * dropped, every question is required, and "go to" / answer routes that pointed at an
 * empty section now point where that empty section would have led.
 */
function respondentSections(all: Section[]): Section[] {
  const byId = new Map(all.map((s, i) => [s.id, i]));
  // Where the flow continues after section i (by its "go to", else the next section).
  const after = (i: number): string => {
    const g = all[i].go_to;
    if (g) return g;
    return i + 1 < all.length ? all[i + 1].id : "submit";
  };
  // Follow a target past empty sections; unknown ids and "submit" stay as they are.
  const land = (target: string): string => {
    const seen = new Set<string>();
    let cur = target;
    while (byId.has(cur) && !all[byId.get(cur)!].questions.length && !seen.has(cur)) {
      seen.add(cur);
      cur = after(byId.get(cur)!);
    }
    return byId.has(cur) && !all[byId.get(cur)!].questions.length ? "submit" : cur;
  };
  return all.flatMap((s, i) =>
    s.questions.length
      ? [
          {
            ...s,
            go_to: land(after(i)),
            questions: s.questions.map((q) => ({
              ...q,
              required: true,
              logic: q.logic.routes
                ? { ...q.logic, routes: Object.fromEntries(Object.entries(q.logic.routes).map(([k, v]) => [k, v ? land(v) : v])) }
                : q.logic,
            })),
          },
        ]
      : [],
  );
}

export function accentStyle(accent: string) {
  return { "--form-accent": accent } as React.CSSProperties;
}

/** Banner + title card shared by every public state (open, closed, confirmation…). */
export function FormHeader({ form, children }: { form: Pick<PublicForm, "title" | "theme">; children?: React.ReactNode }) {
  const logo = assetUrl(form.theme.logo_url);
  return (
    <>
      <FormCover theme={form.theme} className="mb-3 rounded-xl border border-line" />
      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-soft">
        <div className="h-2.5 bg-[var(--form-accent)]" />
        <div className="p-6 sm:p-7">
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element -- user-uploaded image served by the API
            <img src={logo} alt="" className="mb-4 h-12 w-auto max-w-[180px] object-contain" />
          )}
          <h1 className="font-display text-[28px] leading-tight sm:text-[32px]" dir="auto">
            {form.title}
          </h1>
          {children}
        </div>
      </div>
    </>
  );
}

export function FormRenderer({
  slug,
  form,
  t,
  initial,
  editToken,
  onDone,
  screening,
  toolbar,
}: {
  slug: string;
  form: PublicForm;
  t: FormsText;
  /** Editing an earlier response. */
  initial?: { email: string; answers: Record<string, AnswerValue> };
  editToken?: string;
  onDone: (result: SubmitResult) => void;
  /** The consent gate's answers, sent with a new response. */
  screening?: Screening;
  /** Where the page header keeps room for the Print and Sections controls. */
  toolbar?: HTMLElement | null;
}) {
  const sections = useMemo(() => respondentSections(form.sections ?? []), [form.sections]);
  const settings = form.settings!;
  const preview = !!form.preview;
  // Drafts and the offline queue are for new responses on the live form (not previews or edits).
  const offline = !preview && !editToken;
  const [draft] = useState(() => (offline && typeof window !== "undefined" ? loadDraft(slug) : null));
  const [answers, setAnswers] = useState<Answers>(initial?.answers ?? draft?.answers ?? {});
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [email, setEmail] = useState(initial?.email ?? draft?.email ?? "");
  const [history, setHistory] = useState<string[]>(() => {
    const ids = new Set(sections.map((s) => s.id));
    const kept = (draft?.history ?? []).filter((id) => ids.has(id));
    return kept[0] === sections[0]?.id ? kept : [sections[0]?.id];
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [restored, setRestored] = useState(!!draft && Object.keys(draft.answers).length > 0);
  const [queuedOk, setQueuedOk] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  // Keep the draft on this device while the respondent types (files are not kept).
  useEffect(() => {
    if (!offline || queuedOk) return;
    const id = window.setTimeout(() => {
      if (Object.values(answers).some((v) => !isEmpty(v)) || email) saveDraft(slug, { answers, email, history });
    }, 400);
    return () => window.clearTimeout(id);
  }, [offline, queuedOk, slug, answers, email, history]);
  useAutoSync(offline ? slug : null);

  // Questions hidden by a visibility rule: not shown, not checked, not sent, and their answers
  // do not steer routing.
  const visibility = useMemo(() => applyVisibility(sections, answers), [sections, answers]);
  const shownAnswers = visibility.answers;
  const hasShown = (sid: string) => sections.find((s) => s.id === sid)?.questions.some((q) => !visibility.hidden.has(q.id)) ?? false;
  /** Next section with something to show (sections whose questions are all hidden are passed over). */
  function nextShown(from: number): string | null {
    let next = nextTarget(sections, from, shownAnswers);
    const seen = new Set<string>();
    while (next && next !== "submit" && !hasShown(next) && !seen.has(next)) {
      seen.add(next);
      const at = next;
      next = nextTarget(sections, sections.findIndex((s) => s.id === at), shownAnswers);
    }
    return next && next !== "submit" && !hasShown(next) ? "submit" : next;
  }

  const currentId = history[history.length - 1];
  const index = Math.max(0, sections.findIndex((s) => s.id === currentId));
  const section = sections[index];
  const isFirst = history.length === 1;
  const target = section ? nextShown(index) : "submit";
  const isLast = target === "submit";
  const plannedPath = pathOf(sections, shownAnswers).filter((id) => id === sections[0]?.id || hasShown(id));
  const step = Math.max(1, plannedPath.indexOf(currentId) + 1 || history.length);
  const totalSteps = Math.max(step, plannedPath.length);

  const seed = useMemo(() => respondentToken() || slug, [slug]);
  const questions = useMemo(
    () =>
      (section ? (settings.shuffle_questions ? seededShuffle(section.questions, `${seed}:${section.id}`) : section.questions) : []).filter(
        (q) => !visibility.hidden.has(q.id),
      ),
    [section, settings.shuffle_questions, seed, visibility],
  );
  const askEmail = settings.collect_emails === "input";

  // Question numbers across the whole form, in the order respondents see them (hidden ones skipped).
  const numbers = useMemo(() => {
    const out = new Map<string, number>();
    for (const s of sections) {
      const shown = settings.shuffle_questions ? seededShuffle(s.questions, `${seed}:${s.id}`) : s.questions;
      for (const q of shown) if (!visibility.hidden.has(q.id)) out.set(q.id, out.size + 1);
    }
    return out;
  }, [sections, settings.shuffle_questions, seed, visibility]);

  /**
   * Open a section on the path the answers lead through. Going forward skips the checks of the
   * sections in between; Submit still checks every one of them and opens the first with a problem.
   */
  function jumpTo(id: string) {
    const at = plannedPath.indexOf(id);
    if (at < 0) return;
    setHistory(plannedPath.slice(0, at + 1));
    setErrors({});
    setFormError(null);
    scrollTop();
  }

  function setAnswer(qid: string, v: AnswerValue) {
    setAnswers((a) => ({ ...a, [qid]: v }));
    if (errors[qid]) setErrors((e) => omit(e, qid));
  }

  /** Errors for one section, keyed in the order the respondent sees them (email box first). */
  function sectionErrors(s = section, first = isFirst) {
    const out: Record<string, string> = {};
    if (first && askEmail && !EMAIL_RE.test(email.trim())) out.__email = t.validate.email;
    const shown = (settings.shuffle_questions ? seededShuffle(s.questions, `${seed}:${s.id}`) : s.questions).filter((q) => !visibility.hidden.has(q.id));
    for (const q of shown) {
      const picked = files[q.id] ?? [];
      let err = checkAnswer(q, answers[q.id], t, picked.length);
      const mb = q.options.max_size_mb ?? 10;
      const big = picked.find((f) => f.size > mb * 1024 * 1024);
      if (!err && big) err = t.public.tooBig(big.name, mb);
      if (err) out[q.id] = err;
    }
    return out;
  }

  function focusFirstError(errs: Record<string, string>) {
    const first = Object.keys(errs)[0];
    requestAnimationFrame(() => {
      const el = first === "__email" ? document.getElementById("respondent-email") : document.querySelector<HTMLElement>(`[data-question="${first}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      (el?.querySelector<HTMLElement>("input,textarea,select,button") ?? el)?.focus({ preventScroll: true });
    });
  }

  function scrollTop() {
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function goNext() {
    const errs = sectionErrors();
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) return focusFirstError(errs);
    if (target && target !== "submit") {
      setHistory((h) => [...h, target]);
      scrollTop();
    }
  }

  async function submit() {
    setFormError(null);
    // Check every section the respondent went through, not only this one: the first
    // section with an unanswered question is opened and that question gets focus.
    for (let i = 0; i < history.length; i++) {
      const s = sections.find((x) => x.id === history[i]);
      const errs = s ? sectionErrors(s, i === 0) : {};
      if (Object.keys(errs).length) {
        if (i < history.length - 1) setHistory((h) => h.slice(0, i + 1));
        setErrors(errs);
        setFormError(t.public.fixErrors);
        return focusFirstError(errs);
      }
    }
    setErrors({});
    if (preview) return;
    // Only answers on the path the respondent took (the server ignores the others anyway).
    const onPath = new Set(history);
    const payload: Record<string, unknown> = {};
    const upload: Record<string, File[]> = {};
    for (const s of sections) {
      if (!onPath.has(s.id)) continue;
      for (const q of s.questions) {
        if (visibility.hidden.has(q.id)) continue; // hidden by its rule: its answer is not sent
        const v = answers[q.id];
        if (q.type === "file_upload") {
          payload[q.id] = (Array.isArray(v) ? (v as FileAnswer[]) : []).map((f) => f.id);
          if (files[q.id]?.length) upload[q.id] = files[q.id];
        } else if (!isEmpty(v)) payload[q.id] = v;
      }
    }
    const hasNewFiles = Object.values(upload).some((f) => f.length);
    /** Keep the response on this device and send it when the connection is back. */
    const queueIt = () => {
      enqueue(slug, payload, email.trim(), editToken ? undefined : screening);
      clearDraft(slug);
      clearScreening(slug);
      setQueuedOk(true);
      scrollTop();
    };
    if (offline && !navigator.onLine) {
      if (hasNewFiles) return setFormError(t.offline.filesNeedConnection);
      return queueIt();
    }
    setPending(true);
    try {
      const res = editToken
        ? await updateResponse(slug, editToken, payload, email.trim(), upload)
        : await submitResponse(slug, payload, email.trim(), upload, screening);
      if (res.edit_token) storeEditToken(slug, res.edit_token);
      if (offline) clearDraft(slug);
      if (!editToken) clearScreening(slug);
      onDone(editToken ? { ...res, edit_token: editToken } : res);
    } catch (err) {
      // The connection dropped while sending: queue it instead of losing it.
      if (offline && !hasNewFiles && isNetworkError(err)) return queueIt();
      const data = err instanceof ApiError ? (err.data as Record<string, unknown> | null) : null;
      const answerErrors = data && typeof data.answers === "object" && data.answers ? (data.answers as Record<string, string | string[]>) : null;
      if (answerErrors) {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(answerErrors)) mapped[k] = Array.isArray(v) ? v[0] : v;
        // Jump back to the first section on the path that has a problem.
        const bad = sections.find((s) => onPath.has(s.id) && s.questions.some((q) => mapped[q.id]));
        if (bad && bad.id !== currentId) setHistory((h) => h.slice(0, h.indexOf(bad.id) + 1));
        setErrors(mapped);
        setFormError(t.public.fixErrors);
        focusFirstError(mapped);
      } else {
        const fe = fieldErrors(err);
        if (fe.email) {
          setHistory((h) => h.slice(0, 1));
          setErrors({ __email: fe.email });
        }
        setFormError(err instanceof Error ? err.message : t.common.error);
      }
    } finally {
      setPending(false);
    }
  }

  function clearAll() {
    if (!window.confirm(t.public.clearConfirm)) return;
    setAnswers({});
    setFiles({});
    setErrors({});
    setHistory([sections[0]?.id]);
    setRestored(false);
    if (offline) clearDraft(slug);
    scrollTop();
  }

  if (!section) return null;

  if (queuedOk) {
    return (
      <div ref={top} className="scroll-mt-6 space-y-3">
        <OfflineStatus slug={slug} t={t} />
        <div className="rounded-xl border border-line bg-white p-6 shadow-soft">
          <h2 className="font-display text-xl">{t.offline.queuedTitle}</h2>
          <p className="mt-2 text-muted">{t.offline.queuedBody}</p>
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              setFiles({});
              setErrors({});
              setFormError(null);
              setHistory([sections[0]?.id]);
              setQueuedOk(false);
            }}
            className="mt-4 rounded-lg bg-[var(--form-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-soft hover:brightness-110"
          >
            {t.offline.another}
          </button>
        </div>
      </div>
    );
  }
  const hasRequired = sections.some((s) => s.questions.some((q) => q.required));

  return (
    <>
    {toolbar &&
      createPortal(
        <RespondentToolbar
          items={sections
            .filter((s) => s.id === sections[0]?.id || hasShown(s.id))
            .map((s, i) => ({ id: s.id, label: s.title || t.respond.sectionN(i + 1), onPath: plannedPath.includes(s.id), current: s.id === currentId }))}
          onJump={jumpTo}
          onClear={clearAll}
          t={t}
        />,
        toolbar,
      )}
    <PrintView
      title={form.title}
      description={form.description ?? ""}
      sections={sections}
      hidden={visibility.hidden}
      numbers={numbers}
      answers={answers}
      files={files}
      email={email.trim() || form.signed_in_email || ""}
      screening={screening}
      t={t}
    />
    <div ref={top} className="scroll-mt-20 space-y-3 print:hidden">
      {offline && <OfflineStatus slug={slug} t={t} />}
      {restored && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-4 py-3 text-sm text-muted">
          {t.offline.draftRestored}
          <button type="button" onClick={clearAll} className="font-medium text-[var(--form-accent)] underline-offset-2 hover:underline">
            {t.offline.startOver}
          </button>
        </p>
      )}
      {preview && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t.public.preview}
        </p>
      )}
      {editToken && (
        <p role="status" className="rounded-lg border border-line bg-white px-4 py-3 text-sm text-muted">
          {t.public.editingNotice}
        </p>
      )}

      {isFirst ? (
        <FormHeader form={form}>
          {form.description && (
            <p className="mt-3 whitespace-pre-line text-muted" dir="auto">
              {form.description}
            </p>
          )}
          <div className="mt-5 border-t border-line pt-4 text-sm">
            {settings.collect_emails === "verified" && form.signed_in_email && (
              <p className="mb-1 text-primary">
                {t.public.verifiedEmail(form.signed_in_email)}
              </p>
            )}
            {hasRequired && (
              <p className="text-red-700">
                <span aria-hidden>* </span>
                {t.public.requiredNote}
              </p>
            )}
          </div>
        </FormHeader>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-soft">
          <div className="h-1.5 bg-[var(--form-accent)]" />
          <p className="px-6 pt-4 text-sm font-medium text-muted" dir="auto">
            {form.title}
          </p>
          {(section.title || section.description) && (
            <div className="px-6 pt-1 pb-5">
              {section.title && <h2 className="font-display text-xl" dir="auto">{section.title}</h2>}
              {section.description && <p className="mt-1 whitespace-pre-line text-muted" dir="auto">{section.description}</p>}
            </div>
          )}
          {!section.title && !section.description && <div className="pb-4" />}
        </div>
      )}
      {isFirst && (section.title || section.description) && (
        <div className="rounded-xl border border-line bg-white p-5 shadow-soft sm:px-6">
          {section.title && <h2 className="font-display text-xl" dir="auto">{section.title}</h2>}
          {section.description && <p className="mt-1 whitespace-pre-line text-muted" dir="auto">{section.description}</p>}
        </div>
      )}

      {isFirst && askEmail && (
        <div className={`rounded-xl border bg-white p-5 shadow-soft sm:p-6 ${errors.__email ? "border-red-300" : "border-line"}`}>
          <label htmlFor="respondent-email" className="mb-3 block text-[16px] font-medium">
            {t.public.email}
            <span className="ms-1 text-red-600" aria-hidden>
              *
            </span>
          </label>
          <input
            id="respondent-email"
            type="email"
            dir="ltr"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.__email) setErrors((e) => omit(e, "__email"));
            }}
            aria-invalid={errors.__email ? true : undefined}
            aria-describedby={errors.__email ? "respondent-email-err" : undefined}
            className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-[var(--form-accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--form-accent)_20%,transparent)] sm:max-w-md aria-[invalid=true]:border-red-400"
          />
          {errors.__email && (
            <p id="respondent-email-err" role="alert" className="mt-3 text-sm text-red-700">
              {errors.__email}
            </p>
          )}
        </div>
      )}

      {questions.map((q) => (
        <QuestionField
          key={q.id}
          q={q}
          value={answers[q.id]}
          onChange={(v) => setAnswer(q.id, v)}
          files={files[q.id] ?? []}
          onFiles={(list) => {
            setFiles((f) => ({ ...f, [q.id]: list }));
            if (errors[q.id]) setErrors((e) => omit(e, q.id));
          }}
          error={errors[q.id]}
          t={t}
          number={numbers.get(q.id)}
        />
      ))}

      {formError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {formError}
        </p>
      )}

      <BottomNav
        isFirst={isFirst}
        isLast={isLast}
        step={step}
        total={totalSteps}
        showProgress={settings.show_progress}
        primaryLabel={isLast ? (pending ? t.common.loading : editToken ? t.public.saveChanges : t.public.submit) : t.public.next}
        primaryDisabled={isLast && (pending || preview)}
        onBack={() => {
          setHistory((h) => h.slice(0, -1));
          setErrors({});
          scrollTop();
        }}
        onPrimary={isLast ? submit : goNext}
        onBeginning={() => jumpTo(sections[0]?.id)}
        onEnd={() => jumpTo(plannedPath[plannedPath.length - 1])}
        t={t}
      />
    </div>
    </>
  );
}
