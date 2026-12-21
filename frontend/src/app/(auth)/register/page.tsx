"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { CheckIcon, GraduationIcon, PresenterIcon, SearchIcon, UniversityIcon } from "@/components/icons";
import { PlanPicker } from "@/components/onboarding/PlanPicker";
import { StepProgress } from "@/components/onboarding/StepProgress";
import { Button, ErrorNote, Input, PasswordInput, buttonClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { MESSAGES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT, type AccountChoice } from "@/lib/onboard-text";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CHOICES: { key: AccountChoice; Icon: (p: { className?: string }) => React.ReactNode }[] = [
  { key: "student", Icon: GraduationIcon },
  { key: "researcher", Icon: SearchIcon },
  { key: "lecturer", Icon: PresenterIcon },
  { key: "institution", Icon: UniversityIcon },
];

type Stage = "type" | "details" | "plan" | "sent";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-red-700">
      {message}
    </p>
  );
}

/** Hide a field's error as soon as the person edits that field. */
function clearError<K extends string>(
  e: React.FormEvent<HTMLFormElement>,
  set: React.Dispatch<React.SetStateAction<Partial<Record<K, string>>>>,
) {
  const name = (e.target as HTMLInputElement).name as K;
  set((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
}

/** Step 1: four large cards (a radio group). */
function AccountTypeStep({ value, onChange, onNext }: { value: AccountChoice | null; onChange: (v: AccountChoice) => void; onNext: () => void }) {
  const { t, locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const note = value ? o.type.notes[value] : undefined;
  return (
    <form
      className="step-enter"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onNext();
      }}
    >
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[34px]">{o.type.title}</h1>
      <p className="mt-2 text-center text-muted">{o.type.subtitle}</p>
      <fieldset className="mt-8">
        <legend className="sr-only">{o.type.title}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {CHOICES.map(({ key, Icon }) => {
            const card = o.type.cards[key];
            const selected = value === key;
            return (
              <label
                key={key}
                className={`relative flex cursor-pointer gap-4 rounded-2xl border-2 bg-white p-5 transition-all duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover has-[:focus-visible]:ring-offset-2 ${
                  selected ? "border-primary-hover shadow-lift" : "border-line hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"
                }`}
              >
                <input
                  type="radio"
                  name="account_type"
                  value={key}
                  checked={selected}
                  onChange={() => onChange(key)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={`grid size-12 shrink-0 place-items-center rounded-xl transition-colors ${
                    selected ? "bg-primary-hover text-white" : "bg-tint text-primary-hover"
                  }`}
                >
                  <Icon className="size-6" />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-lg leading-snug">{card.title}</span>
                  <span className="mt-1.5 block space-y-1 text-sm text-muted">
                    {card.points.map((p) => (
                      <span key={p} className="block">
                        {p}
                      </span>
                    ))}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={`absolute end-4 top-4 grid size-6 place-items-center rounded-full border-2 transition-colors ${
                    selected ? "border-primary-hover bg-primary-hover text-white" : "border-line bg-white text-transparent"
                  }`}
                >
                  <CheckIcon className="size-3.5" />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {note && (
        <p role="status" className="step-enter mt-5 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          {note}
        </p>
      )}
      <div className="mx-auto mt-8 max-w-md">
        <Button type="submit" size="lg" className="w-full" disabled={!value}>
          {o.continue}
        </Button>
        <p className="mt-6 text-center text-sm text-muted">
          {t.auth.haveAccount}{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-2 hover:text-primary-hover hover:underline">
            {t.auth.signInLink}
          </Link>
        </p>
      </div>
    </form>
  );
}

const ACCOUNT_FIELDS = ["full_name", "email", "password", "confirm"] as const;
type AccountField = (typeof ACCOUNT_FIELDS)[number];

/** Step 2 for students, researchers and lecturers: the existing /auth/register. */
function AccountStep({
  choice,
  onBack,
  onStart,
  onDone,
}: {
  choice: Exclude<AccountChoice, "institution">;
  onBack: () => void;
  /** Called before signing in, so the page does not redirect a brand-new account away from step 3. */
  onStart: (busy: boolean) => void;
  onDone: () => void;
}) {
  const { register } = useAuth();
  const { t, locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AccountField, string>>>({});
  const [pending, setPending] = useState(false);

  function validate(v: Record<AccountField, string>) {
    const errs: Partial<Record<AccountField, string>> = {};
    if (!v.full_name.trim()) errs.full_name = t.auth.nameRequired;
    if (!EMAIL_RE.test(v.email.trim())) errs.email = t.auth.emailInvalid;
    if (v.password.length < 8) errs.password = t.auth.passwordShort;
    if (v.confirm !== v.password) errs.confirm = t.auth.passwordMismatch;
    return errs;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const values = Object.fromEntries(ACCOUNT_FIELDS.map((f) => [f, String(form.get(f) ?? "")])) as Record<AccountField, string>;
    const errs = validate(values);
    setFieldErrors(errs);
    setError(null);
    if (Object.keys(errs).length) return;
    setPending(true);
    onStart(true);
    try {
      await register({
        full_name: values.full_name.trim(),
        email: values.email.trim(),
        password: values.password,
        locale,
        account_type: choice,
      });
      onDone();
    } catch (err) {
      onStart(false);
      const message = err instanceof Error ? err.message : t.common.error;
      // Django translates its built-in errors; this SORES message only exists in English there.
      setError(message === MESSAGES.en.auth.emailTaken ? t.auth.emailTaken : message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="step-enter mx-auto max-w-md">
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{o.details.title}</h1>
      <p className="mt-2 text-center text-sm text-muted">
        {o.details.subtitle(o.type.cards[choice].title)} ·{" "}
        <button type="button" onClick={onBack} className="font-medium text-primary-hover underline-offset-2 hover:underline">
          {o.details.change}
        </button>
      </p>

      <div className="mt-8">
        <OAuthButtons />
      </div>
      <OrDivider />

      <form onSubmit={onSubmit} onInput={(e) => clearError(e, setFieldErrors)} className="space-y-4" noValidate>
        <div>
          <Input
            label={t.auth.fullName}
            id="full_name"
            name="full_name"
            autoComplete="name"
            required
            aria-invalid={!!fieldErrors.full_name}
            aria-describedby={fieldErrors.full_name ? "full_name-error" : undefined}
          />
          <FieldError id="full_name-error" message={fieldErrors.full_name} />
        </div>
        <div>
          <Input
            label={t.auth.email}
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            dir="ltr"
            required
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
          />
          <FieldError id="email-error" message={fieldErrors.email} />
        </div>
        <div>
          <PasswordInput
            label={t.auth.passwordHint}
            showLabel={t.auth.showPassword}
            hideLabel={t.auth.hidePassword}
            id="password"
            name="password"
            autoComplete="new-password"
            minLength={8}
            dir="ltr"
            required
            aria-invalid={!!fieldErrors.password}
            aria-describedby={fieldErrors.password ? "password-error" : undefined}
          />
          <FieldError id="password-error" message={fieldErrors.password} />
        </div>
        <div>
          <PasswordInput
            label={t.auth.confirmPassword}
            showLabel={t.auth.showPassword}
            hideLabel={t.auth.hidePassword}
            id="confirm"
            name="confirm"
            autoComplete="new-password"
            dir="ltr"
            required
            aria-invalid={!!fieldErrors.confirm}
            aria-describedby={fieldErrors.confirm ? "confirm-error" : undefined}
          />
          <FieldError id="confirm-error" message={fieldErrors.confirm} />
        </div>
        <ErrorNote message={error} />
        <div className="flex gap-3 pt-2">
          <Button variant="outline" size="lg" onClick={onBack} disabled={pending}>
            {o.back}
          </Button>
          <Button type="submit" size="lg" disabled={pending} className="flex-1">
            {pending ? t.auth.signUpPending : t.auth.signUpSubmit}
          </Button>
        </div>
      </form>
      <LegalNote />
    </div>
  );
}

const INST_FIELDS = ["name", "domain", "contact_name", "contact_email", "contact_phone", "country", "city", "message"] as const;
type InstField = (typeof INST_FIELDS)[number];

/** Step 2 for universities: the existing public request, reviewed by the Super Admin. */
function InstitutionStep({ onBack, onSent }: { onBack: () => void; onSent: (name: string, email: string) => void }) {
  const { t, locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const f = o.institution.fields;
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<InstField, string>>>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const v = Object.fromEntries(INST_FIELDS.map((k) => [k, String(form.get(k) ?? "").trim()])) as Record<InstField, string>;
    const errs: Partial<Record<InstField, string>> = {};
    if (!v.name) errs.name = o.institution.required;
    if (!v.contact_name) errs.contact_name = o.institution.required;
    if (!EMAIL_RE.test(v.contact_email)) errs.contact_email = t.auth.emailInvalid;
    setFieldErrors(errs);
    setError(null);
    if (Object.keys(errs).length) return;
    setPending(true);
    try {
      const body = Object.fromEntries(Object.entries(v).filter(([, val]) => val));
      await api("/public/institutions/register", { method: "POST", body: JSON.stringify(body) }, false);
      onSent(v.name, v.contact_email);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setPending(false);
    }
  }

  const field = (k: InstField, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Input
        label={label}
        id={`inst-${k}`}
        name={k}
        aria-invalid={!!fieldErrors[k]}
        aria-describedby={fieldErrors[k] ? `inst-${k}-error` : undefined}
        {...extra}
      />
      <FieldError id={`inst-${k}-error`} message={fieldErrors[k]} />
    </div>
  );

  return (
    <div className="step-enter mx-auto max-w-xl">
      <h1 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{o.institution.title}</h1>
      <p className="mt-2 text-center text-sm text-muted">{o.institution.subtitle}</p>
      <form onSubmit={onSubmit} onInput={(e) => clearError(e, setFieldErrors)} className="mt-8 space-y-4" noValidate>
        {field("name", f.name, { required: true, maxLength: 200, autoComplete: "organization" })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("contact_name", f.contactName, { required: true, maxLength: 150, autoComplete: "name" })}
          {field("contact_email", f.contactEmail, { required: true, type: "email", dir: "ltr", autoComplete: "email" })}
          {field("contact_phone", f.contactPhone, { type: "tel", dir: "ltr", maxLength: 30, autoComplete: "tel" })}
          {field("domain", f.domain, { dir: "ltr", maxLength: 120, placeholder: "example.edu.so" })}
          {field("country", f.country, { maxLength: 80, autoComplete: "country-name" })}
          {field("city", f.city, { maxLength: 80, autoComplete: "address-level2" })}
        </div>
        <label htmlFor="inst-message" className="block">
          <span className="mb-1.5 block text-sm font-medium text-primary">{f.message}</span>
          <textarea
            id="inst-message"
            name="message"
            rows={3}
            maxLength={1000}
            className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
          />
        </label>
        <ErrorNote message={error} />
        <div className="flex gap-3 pt-2">
          <Button variant="outline" size="lg" onClick={onBack} disabled={pending}>
            {o.back}
          </Button>
          <Button type="submit" size="lg" disabled={pending} className="flex-1">
            {pending ? o.institution.pending : o.institution.submit}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function RegisterPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("type");
  const [choice, setChoice] = useState<AccountChoice | null>(null);
  const [sent, setSent] = useState<{ name: string; email: string } | null>(null);
  const [registering, setRegistering] = useState(false);

  // Someone already signed in who opens /register goes to the app; a new account stays for step 3.
  useEffect(() => {
    if (user && stage !== "plan" && !registering) router.replace(afterSignIn(user.role));
  }, [user, stage, registering, router]);

  const institution = choice === "institution";
  const steps = [o.steps.type, o.steps.details, institution ? o.steps.review : o.steps.plan];
  const current = { type: 0, details: 1, plan: 2, sent: 3 }[stage];

  return (
    <div className="space-y-10">
      <StepProgress steps={steps} current={current} caption={o.stepOf(Math.min(current + 1, 3), 3)} />

      <div key={stage}>
        {stage === "type" && <AccountTypeStep value={choice} onChange={setChoice} onNext={() => setStage("details")} />}

        {stage === "details" && choice && choice !== "institution" && (
          <AccountStep
            choice={choice}
            onBack={() => setStage("type")}
            onStart={setRegistering}
            onDone={() => setStage("plan")}
          />
        )}
        {stage === "details" && institution && (
          <InstitutionStep
            onBack={() => setStage("type")}
            onSent={(name, email) => {
              setSent({ name, email });
              setStage("sent");
            }}
          />
        )}

        {stage === "plan" && user && <PlanPicker finishHref={afterSignIn()} onLater={() => router.replace(afterSignIn())} />}
        {stage === "plan" && !user && <p className="text-center text-muted">…</p>}

        {stage === "sent" && sent && (
          <div className="step-enter mx-auto max-w-lg text-center">
            <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-primary-hover text-white">
              <CheckIcon className="size-7" />
            </span>
            <h1 className="mt-5 font-display text-[28px] leading-tight">{o.institution.doneTitle}</h1>
            <p className="mt-3 text-muted">{o.institution.doneBody(sent.name, sent.email)}</p>
            <Link href="/" className={buttonClass("outline", "lg", "mt-8")}>
              {o.institution.home}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
