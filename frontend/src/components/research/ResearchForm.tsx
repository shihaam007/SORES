"use client";

// "New research" / "Edit research" side drawer: write the research, save it as a draft,
// or save and submit it for publication in one step.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CloseIcon, DownloadIcon, FileIcon, UploadIcon } from "@/components/icons";
import { Button, ErrorNote } from "@/components/ui";
import { fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { listRepositories, type Repository } from "@/lib/repositories";
import {
  ATTACHMENT_EXTENSIONS,
  LIMITS,
  RESEARCH_LANGUAGES,
  researchApi,
  type Person,
  type Project,
  type ProjectInput,
  type ResearchLanguage,
} from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";

type Mode = "draft" | "submit";
type ErrorKey = "title" | "abstract" | "field" | "keywords" | "co_authors" | "repository" | "language" | "supervisor" | "notes" | "file";

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight disabled:bg-soft disabled:text-muted aria-[invalid=true]:border-red-400";

function FieldShell({
  id,
  label,
  required,
  hint,
  error,
  counter,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string;
  counter?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-primary">
          {label}
          {required && (
            <span aria-hidden className="ms-0.5 text-primary-hover">
              *
            </span>
          )}
        </label>
        {counter && <span className="text-xs tabular-nums text-muted">{counter}</span>}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** Chips + text box: Enter or comma adds, Backspace on an empty box removes the last chip. */
function TagInput({
  id,
  values,
  onChange,
  max,
  maxLength,
  placeholder,
  removeLabel,
  invalid,
  describedBy,
  onLimit,
}: {
  id: string;
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  maxLength: number;
  placeholder: string;
  removeLabel: (v: string) => string;
  invalid?: boolean;
  describedBy?: string;
  onLimit: () => void;
}) {
  const [text, setText] = useState("");

  function commit(raw: string) {
    const parts = raw.split(",").map((p) => p.split(/\s+/).join(" ").trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    for (const p of parts) {
      if (next.length >= max) {
        onLimit();
        break;
      }
      if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p.slice(0, maxLength));
    }
    onChange(next);
    setText("");
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 transition focus-within:border-primary-hover focus-within:ring-2 focus-within:ring-highlight ${
        invalid ? "border-red-400" : "border-line"
      }`}
    >
      {values.map((v) => (
        <span key={v} className="inline-flex max-w-full items-center gap-1 rounded-full bg-highlight/70 py-1 ps-3 pe-1 text-sm text-primary">
          <span className="truncate">{v}</span>
          <button
            type="button"
            onClick={() => onChange(values.filter((x) => x !== v))}
            aria-label={removeLabel(v)}
            className="grid size-5 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-accent hover:text-on-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
          >
            <CloseIcon className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={text}
        maxLength={maxLength}
        onChange={(e) => {
          if (e.target.value.includes(",")) commit(e.target.value);
          else setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            commit(text);
          } else if (e.key === "Backspace" && !text && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => commit(text)}
        placeholder={values.length >= max ? "" : placeholder}
        disabled={values.length >= max}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="min-w-[10rem] flex-1 bg-transparent px-1.5 py-1 text-[15px] outline-none placeholder:text-muted/70 disabled:cursor-not-allowed"
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line-soft pt-6 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold tracking-[0.12em] text-primary-hover uppercase rtl:tracking-normal">{title}</h3>
      {children}
    </section>
  );
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function ResearchForm({
  project,
  onClose,
  onSaved,
}: {
  project?: Project;
  onClose: () => void;
  /** Called after every successful save (the drawer may stay open, e.g. when submission failed). */
  onSaved: (project: Project, message: string, close: boolean) => void;
}) {
  const { locale } = useLocale();
  const { user } = useAuth();
  const r = RS_TEXT[locale].research;
  const f = r.form;
  const uid = useId();
  const ids = {
    title: `${uid}-title`,
    abstract: `${uid}-abstract`,
    keywords: `${uid}-keywords`,
    field: `${uid}-field`,
    categories: `${uid}-categories`,
    repository: `${uid}-repository`,
    co_authors: `${uid}-coauthors`,
    supervisor: `${uid}-supervisor`,
    file: `${uid}-file`,
    notes: `${uid}-notes`,
  };

  const [saved, setSaved] = useState<Project | undefined>(project);
  const [title, setTitle] = useState(project?.title ?? "");
  const [abstract, setAbstract] = useState(project?.abstract ?? "");
  const [keywords, setKeywords] = useState<string[]>(project?.keywords ?? []);
  const [field, setField] = useState(project?.field ?? "");
  const [repository, setRepository] = useState(project?.repository?.id ?? "");
  const [language, setLanguage] = useState<ResearchLanguage>(project?.language ?? "en");
  const [coAuthors, setCoAuthors] = useState<string[]>(project?.co_authors ?? []);
  const [supervisor, setSupervisor] = useState(project?.supervisor?.id ?? "");
  const [notes, setNotes] = useState(project?.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [removeFile, setRemoveFile] = useState(false);

  const [repos, setRepos] = useState<Repository[] | null>(null);
  const [lecturers, setLecturers] = useState<Person[] | null>(null);
  const [errors, setErrors] = useState<Partial<Record<ErrorKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState<Mode | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listRepositories().then(setRepos).catch(() => setRepos([]));
    researchApi.supervisors().then(setLecturers).catch(() => setLecturers([]));
  }, []);

  const dirty =
    title !== (saved?.title ?? "") ||
    abstract !== (saved?.abstract ?? "") ||
    field !== (saved?.field ?? "") ||
    notes !== (saved?.notes ?? "") ||
    language !== (saved?.language ?? "en") ||
    repository !== (saved?.repository?.id ?? "") ||
    supervisor !== (saved?.supervisor?.id ?? "") ||
    !sameList(keywords, saved?.keywords ?? []) ||
    !sameList(coAuthors, saved?.co_authors ?? []) ||
    file !== null ||
    removeFile;

  const requestClose = useCallback(() => {
    if (pending) return;
    if (dirty && !window.confirm(f.discard)) return;
    onClose();
  }, [pending, dirty, f.discard, onClose]);

  // Escape closes; focus the title on open; give focus back on close; keep Tab inside the drawer.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    titleRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      } else if (e.key === "Tab" && panelRef.current) {
        const items = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])',
        );
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  function pickFile(next: File | undefined) {
    if (!next) return;
    const name = next.name.toLowerCase();
    if (!ATTACHMENT_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      setErrors((e) => ({ ...e, file: f.errors.fileType }));
    } else if (next.size > LIMITS.fileBytes) {
      setErrors((e) => ({ ...e, file: f.errors.fileSize }));
    } else {
      setErrors((e) => ({ ...e, file: undefined }));
      setFile(next);
      setRemoveFile(false);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  function validate(mode: Mode) {
    const e: Partial<Record<ErrorKey, string>> = {};
    if (title.trim().length < 3) e.title = f.errors.title;
    if (mode === "submit") {
      if (abstract.trim().length < LIMITS.abstractMinToSubmit) e.abstract = f.errors.abstract;
      if (!field.trim()) e.field = f.errors.category;
      if (keywords.length === 0) e.keywords = f.errors.keywords;
    }
    return e;
  }

  function focusFirst(e: Partial<Record<ErrorKey, string>>) {
    const order: ErrorKey[] = ["title", "abstract", "keywords", "field", "repository", "co_authors", "supervisor", "file", "notes"];
    const key = order.find((k) => e[k]);
    if (key) document.getElementById(ids[key as keyof typeof ids])?.focus();
  }

  async function save(mode: Mode) {
    const e = validate(mode);
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      setFormError(f.errors.fix);
      focusFirst(e);
      return;
    }
    setFormError(null);
    setPending(mode);

    const body: ProjectInput = {
      title: title.trim(),
      abstract: abstract.trim(),
      field: field.trim(),
      keywords,
      supervisor: supervisor || null,
      language,
      co_authors: coAuthors,
      repository: repository || null,
      notes: notes.trim(),
    };

    let current = saved;
    try {
      current = current ? await researchApi.update(current.id, body) : await researchApi.create(body);
      if (file) current = await researchApi.uploadAttachment(current.id, file);
      else if (removeFile && current.attachment) current = await researchApi.removeAttachment(current.id);
    } catch (err) {
      // The research itself may already be saved (e.g. only the upload failed): keep the list in sync.
      if (current && current !== saved) {
        setSaved(current);
        onSaved(current, f.done.draft, false);
      }
      const fe = fieldErrors(err);
      const mapped: Partial<Record<ErrorKey, string>> = {};
      for (const k of ["title", "abstract", "field", "keywords", "co_authors", "repository", "language", "supervisor", "notes"] as const) {
        if (fe[k]) mapped[k] = fe[k];
      }
      if (fe.file) mapped.file = fe.file;
      setErrors(mapped);
      setFormError(Object.keys(mapped).length ? f.errors.fix : fe.detail || (err instanceof Error ? err.message : f.errors.fix));
      focusFirst(mapped);
      setPending(null);
      return;
    }

    setSaved(current);
    setFile(null);
    setRemoveFile(false);
    setAbstract(current.abstract);
    setTitle(current.title);
    setKeywords(current.keywords);
    setCoAuthors(current.co_authors);
    setNotes(current.notes);
    setField(current.field);

    if (mode === "draft") {
      setPending(null);
      onSaved(current, f.done.draft, true);
      return;
    }

    try {
      const submitted = await researchApi.submit(current.id, "");
      setPending(null);
      onSaved(submitted, f.done.submitted, true);
    } catch (err) {
      onSaved(current, f.done.draft, false);
      const fe = fieldErrors(err);
      setFormError(`${f.done.partial} ${fe.abstract || fe.detail || (err instanceof Error ? err.message : "")}`.trim());
      setPending(null);
    }
  }

  const supervisorOptions =
    saved?.supervisor && lecturers && !lecturers.some((l) => l.id === saved.supervisor?.id)
      ? [saved.supervisor, ...lecturers]
      : (lecturers ?? []);
  const existingFile = !removeFile && !file ? saved?.attachment : null;
  const busy = pending !== null;
  const describe = (key: ErrorKey, hasHint = false) =>
    errors[key] ? `${ids[key as keyof typeof ids]}-error` : hasHint ? `${ids[key as keyof typeof ids]}-hint` : undefined;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button
        type="button"
        tabIndex={-1}
        aria-label={f.close}
        onClick={requestClose}
        className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-heading`}
        className="relative flex h-full w-full max-w-2xl flex-col bg-page shadow-lift"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-5 sm:px-8">
          <div className="min-w-0">
            <h2 id={`${uid}-heading`} className="font-display text-2xl leading-tight">
              {saved ? f.editTitle : f.newTitle}
            </h2>
            <p className="mt-1 text-sm text-muted">{f.intro}</p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={busy}
            aria-label={f.close}
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted transition-colors hover:bg-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:opacity-50"
          >
            <CloseIcon className="size-5" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-8">
          <Section title={f.sections.basics}>
            <FieldShell id={ids.title} label={f.title} required error={errors.title}>
              <input
                ref={titleRef}
                id={ids.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={LIMITS.title}
                placeholder={f.titlePlaceholder}
                aria-invalid={!!errors.title || undefined}
                aria-describedby={describe("title")}
                aria-required
                className={inputClass}
              />
            </FieldShell>

            <FieldShell
              id={ids.abstract}
              label={f.abstract}
              error={errors.abstract}
              counter={f.abstractCount(abstract.length, LIMITS.abstract)}
            >
              <textarea
                id={ids.abstract}
                value={abstract}
                onChange={(e) => setAbstract(e.target.value)}
                rows={7}
                maxLength={LIMITS.abstract}
                placeholder={f.abstractPlaceholder}
                aria-invalid={!!errors.abstract || undefined}
                aria-describedby={describe("abstract")}
                className={`${inputClass} resize-y leading-relaxed`}
              />
            </FieldShell>

            <FieldShell
              id={ids.keywords}
              label={f.keywords}
              error={errors.keywords}
              hint={f.keywordsHint(keywords.length, LIMITS.keywords)}
            >
              <TagInput
                id={ids.keywords}
                values={keywords}
                onChange={(v) => {
                  setKeywords(v);
                  if (v.length) setErrors((e) => ({ ...e, keywords: undefined }));
                }}
                max={LIMITS.keywords}
                maxLength={LIMITS.keyword}
                placeholder={f.keywordsPlaceholder}
                removeLabel={f.remove}
                invalid={!!errors.keywords}
                describedBy={describe("keywords", true)}
                onLimit={() => setErrors((e) => ({ ...e, keywords: f.errors.tooMany }))}
              />
            </FieldShell>
          </Section>

          <Section title={f.sections.details}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldShell id={ids.field} label={f.category} error={errors.field}>
                <input
                  id={ids.field}
                  list={ids.categories}
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                  maxLength={LIMITS.field}
                  placeholder={f.categoryPlaceholder}
                  aria-invalid={!!errors.field || undefined}
                  aria-describedby={describe("field")}
                  className={inputClass}
                />
                <datalist id={ids.categories}>
                  {f.categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </FieldShell>

              <FieldShell id={ids.repository} label={f.repository} error={errors.repository} hint={f.repositoryHint}>
                <select
                  id={ids.repository}
                  value={repository}
                  onChange={(e) => setRepository(e.target.value)}
                  disabled={repos === null}
                  aria-invalid={!!errors.repository || undefined}
                  aria-describedby={describe("repository", true)}
                  className={inputClass}
                >
                  <option value="">{f.noRepository}</option>
                  {saved?.repository && repos && !repos.some((x) => x.id === saved.repository?.id) && (
                    <option value={saved.repository.id}>{saved.repository.name}</option>
                  )}
                  {(repos ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </FieldShell>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-primary">{f.language}</legend>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {RESEARCH_LANGUAGES.map((l) => (
                  <label
                    key={l}
                    className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                      language === l
                        ? "border-accent bg-highlight/60 text-primary"
                        : "border-line bg-white text-muted hover:border-primary/30 hover:text-primary"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${uid}-language`}
                      value={l}
                      checked={language === l}
                      onChange={() => setLanguage(l)}
                      className="sr-only"
                    />
                    {f.languages[l]}
                  </label>
                ))}
              </div>
            </fieldset>
          </Section>

          <Section title={f.sections.people}>
            <div className="flex items-center gap-3 rounded-lg border border-line bg-white px-3.5 py-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">
                {(user?.full_name.trim()[0] ?? "?").toUpperCase()}
              </span>
              <div className="min-w-0 text-sm">
                <p className="truncate font-medium">
                  {saved?.owner.full_name ?? user?.full_name}{" "}
                  <span className="font-normal text-muted">({f.you})</span>
                </p>
                <p className="text-xs text-muted">{f.mainAuthor}</p>
              </div>
            </div>

            <FieldShell
              id={ids.co_authors}
              label={f.coAuthors}
              error={errors.co_authors}
              hint={f.coAuthorsHint(coAuthors.length, LIMITS.coAuthors)}
            >
              <TagInput
                id={ids.co_authors}
                values={coAuthors}
                onChange={setCoAuthors}
                max={LIMITS.coAuthors}
                maxLength={LIMITS.coAuthor}
                placeholder={f.coAuthorsPlaceholder}
                removeLabel={f.remove}
                invalid={!!errors.co_authors}
                describedBy={describe("co_authors", true)}
                onLimit={() => setErrors((e) => ({ ...e, co_authors: f.errors.tooMany }))}
              />
            </FieldShell>

            <FieldShell
              id={ids.supervisor}
              label={f.supervisor}
              error={errors.supervisor}
              hint={lecturers && supervisorOptions.length === 0 ? r.fields.noLecturers : r.fields.supervisorHint}
            >
              <select
                id={ids.supervisor}
                value={supervisor}
                onChange={(e) => setSupervisor(e.target.value)}
                disabled={lecturers === null || supervisorOptions.length === 0}
                aria-invalid={!!errors.supervisor || undefined}
                aria-describedby={describe("supervisor", true)}
                className={inputClass}
              >
                <option value="">{r.fields.noSupervisor}</option>
                {supervisorOptions.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.full_name}
                  </option>
                ))}
              </select>
            </FieldShell>
          </Section>

          <Section title={f.sections.files}>
            <FieldShell id={ids.file} label={f.file} error={errors.file} hint={f.fileHint}>
              <input
                ref={fileRef}
                id={ids.file}
                type="file"
                accept={ATTACHMENT_EXTENSIONS.join(",")}
                onChange={(e) => pickFile(e.target.files?.[0])}
                className="sr-only"
                aria-describedby={describe("file", true)}
              />
              {file || existingFile ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-3.5 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-primary-hover">
                    <FileIcon className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium" dir="auto">
                      {file ? file.name : existingFile?.name}
                    </span>
                    {file && <span className="text-xs text-muted">{formatBytes(file.size, locale)}</span>}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {existingFile && saved && (
                      <Button size="sm" variant="ghost" onClick={() => researchApi.downloadAttachment(saved).catch(() => {})}>
                        <DownloadIcon className="size-4" />
                        {f.download}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
                      {f.replaceFile}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        if (file) setFile(null);
                        else setRemoveFile(true);
                      }}
                      className="text-red-700 hover:bg-red-50"
                    >
                      {f.removeFile}
                    </Button>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    pickFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-7 text-center transition-colors hover:border-accent/60 hover:bg-highlight/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    errors.file ? "border-red-300 bg-red-50/40" : "border-line bg-white"
                  }`}
                >
                  <span className="grid size-10 place-items-center rounded-full bg-tint text-primary-hover">
                    <UploadIcon className="size-5" />
                  </span>
                  <span className="text-sm font-medium text-primary">{f.chooseFile}</span>
                </button>
              )}
            </FieldShell>

            <FieldShell
              id={ids.notes}
              label={f.notes}
              error={errors.notes}
              counter={notes.length ? `${notes.length} / ${LIMITS.notes}` : undefined}
            >
              <textarea
                id={ids.notes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                maxLength={LIMITS.notes}
                placeholder={f.notesPlaceholder}
                aria-invalid={!!errors.notes || undefined}
                aria-describedby={describe("notes")}
                className={`${inputClass} resize-y`}
              />
            </FieldShell>
          </Section>
        </div>

        <footer className="border-t border-line bg-white px-5 py-4 sm:px-8">
          <div aria-live="assertive">
            <ErrorNote message={formError} />
          </div>
          <p className={`text-xs text-muted ${formError ? "mt-3" : ""}`}>{f.submitNote}</p>
          <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Button variant="ghost" onClick={requestClose} disabled={busy} className="sm:me-auto">
              {f.cancel}
            </Button>
            <Button variant="outline" onClick={() => save("draft")} disabled={busy}>
              {pending === "draft" ? f.savingDraft : f.saveDraft}
            </Button>
            <Button onClick={() => save("submit")} disabled={busy}>
              {pending === "submit" ? f.submitting : f.submit}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}

function formatBytes(bytes: number, locale: string) {
  const mb = bytes / (1024 * 1024);
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: mb >= 1 ? 1 : 0 });
  return mb >= 1 ? `${fmt.format(mb)} MB` : `${fmt.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}
