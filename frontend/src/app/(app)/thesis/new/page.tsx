"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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
    citation_style: "apa7" as (typeof STYLES)[number],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const created = useRef(false);

  // Next.js keeps this page (and its state) after it is left. Once a thesis has been created, the next
  // visit starts with an empty title and a working button; a form left half-filled stays as it was.
  useEffect(
    () => () => {
      if (!created.current) return;
      created.current = false;
      setBusy(false);
      setForm((f) => ({ ...f, title: "", field: "" }));
    },
    [],
  );

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const body: ThesisInput = {
      title: form.title,
      field: form.field,
      level: form.level,
      language: form.language,
      citation_style: form.citation_style,
    };
    try {
      const t = await thesisWorkApi.create(body);
      created.current = true;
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
