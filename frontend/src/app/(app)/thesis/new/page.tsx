"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRightIcon } from "@/components/icons";
import { Field, fieldClass } from "@/components/thesis/fields";
import { workError } from "@/components/thesis/work";
import { Button, Card, ErrorNote } from "@/components/ui";
import { fieldErrors } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type ThesisInput, type ThesisLanguage, type ThesisLevel } from "@/lib/thesis-api";
import { WORK_TEXT } from "@/lib/thesis-text";

const LEVELS: ThesisLevel[] = ["diploma", "bachelor", "master", "phd"];
const LANGS: ThesisLanguage[] = ["en", "so", "ar"];
const STYLES = ["apa7", "harvard", "ieee"] as const;

/** /thesis/new: the intake form. Creating the thesis also starts the Chapter One draft. */
export default function NewThesisPage() {
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const router = useRouter();
  const [form, setForm] = useState({
    title: "",
    field: "",
    level: "bachelor" as ThesisLevel,
    language: locale as ThesisLanguage,
    university: "",
    citation_style: "apa7" as (typeof STYLES)[number],
    requirements: "",
    study_area: "",
    population: "",
    supervisor: "",
    supervisor_notes: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const details: Record<string, string> = {};
    for (const k of ["study_area", "population", "supervisor", "supervisor_notes"] as const) if (form[k].trim()) details[k] = form[k].trim();
    const body: ThesisInput = {
      title: form.title,
      field: form.field,
      level: form.level,
      language: form.language,
      university: form.university,
      citation_style: form.citation_style,
      requirements: form.requirements,
      details,
    };
    try {
      const t = await thesisWorkApi.create(body);
      router.push(`/thesis/${t.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(workError(err, tx));
      setBusy(false);
    }
  }

  const aria = (k: string) => ({ "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `t-${k}-error` : `t-${k}-hint` });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/thesis" className="text-sm font-medium text-muted hover:text-primary">
        ← {tx.intake.back}
      </Link>
      <div>
        <h1 className="font-display text-[28px] leading-tight">{tx.intake.title}</h1>
        <p className="mt-1.5 text-muted">{tx.intake.subtitle}</p>
      </div>
      <form onSubmit={submit} noValidate>
        <Card className="space-y-5 p-5 sm:p-7">
          <Field id="t-title" label={tx.intake.researchTitle} hint={tx.intake.researchTitleHint} error={errors.title}>
            <textarea id="t-title" required minLength={10} maxLength={300} rows={2} value={form.title} onChange={(e) => set("title", e.target.value)} className={`${fieldClass} resize-y`} {...aria("title")} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="t-field" label={tx.intake.field} optional={tx.intake.optional} error={errors.field}>
              <input id="t-field" maxLength={120} value={form.field} onChange={(e) => set("field", e.target.value)} className={fieldClass} {...aria("field")} />
            </Field>
            <Field id="t-university" label={tx.intake.university} optional={tx.intake.optional} error={errors.university}>
              <input id="t-university" maxLength={200} value={form.university} onChange={(e) => set("university", e.target.value)} className={fieldClass} {...aria("university")} />
            </Field>
            <Field id="t-level" label={tx.intake.level} error={errors.level}>
              <select id="t-level" value={form.level} onChange={(e) => set("level", e.target.value)} className={fieldClass}>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>{tx.levels[l]}</option>
                ))}
              </select>
            </Field>
            <Field id="t-language" label={tx.intake.language} error={errors.language}>
              <select id="t-language" value={form.language} onChange={(e) => set("language", e.target.value)} className={fieldClass}>
                {LANGS.map((l) => (
                  <option key={l} value={l}>{tx.languages[l]}</option>
                ))}
              </select>
            </Field>
            <Field id="t-citation" label={tx.intake.citation} error={errors.citation_style}>
              <select id="t-citation" value={form.citation_style} onChange={(e) => set("citation_style", e.target.value)} className={fieldClass}>
                {STYLES.map((s) => (
                  <option key={s} value={s}>{tx.styles[s]}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field id="t-requirements" label={tx.intake.requirements} optional={tx.intake.optional} hint={tx.intake.requirementsHint} error={errors.requirements}>
            <textarea id="t-requirements" rows={4} maxLength={10000} value={form.requirements} onChange={(e) => set("requirements", e.target.value)} className={`${fieldClass} resize-y`} {...aria("requirements")} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="t-study_area" label={tx.intake.studyArea} optional={tx.intake.optional} error={errors.details}>
              <input id="t-study_area" maxLength={2000} value={form.study_area} onChange={(e) => set("study_area", e.target.value)} className={fieldClass} />
            </Field>
            <Field id="t-population" label={tx.intake.population} optional={tx.intake.optional}>
              <input id="t-population" maxLength={2000} value={form.population} onChange={(e) => set("population", e.target.value)} className={fieldClass} />
            </Field>
            <Field id="t-supervisor" label={tx.intake.supervisor} optional={tx.intake.optional}>
              <input id="t-supervisor" maxLength={2000} value={form.supervisor} onChange={(e) => set("supervisor", e.target.value)} className={fieldClass} />
            </Field>
          </div>
          <Field id="t-supervisor_notes" label={tx.intake.supervisorNotes} optional={tx.intake.optional}>
            <textarea id="t-supervisor_notes" rows={3} maxLength={2000} value={form.supervisor_notes} onChange={(e) => set("supervisor_notes", e.target.value)} className={`${fieldClass} resize-y`} />
          </Field>
          <p className="rounded-lg bg-soft px-3.5 py-2.5 text-sm text-muted">{tx.intake.honest}</p>
          <ErrorNote message={error} />
          <Button type="submit" size="lg" disabled={busy || form.title.trim().length < 10} className="w-full sm:w-auto">
            {busy ? tx.intake.submitting : tx.intake.submit}
            {!busy && <ArrowRightIcon className="size-4 rtl:rotate-180" />}
          </Button>
        </Card>
      </form>
    </div>
  );
}
