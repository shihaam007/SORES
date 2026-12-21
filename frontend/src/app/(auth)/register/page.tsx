"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { SignedInNotice } from "@/components/auth/SignedInNotice";
import { BriefcaseIcon, CheckIcon, GraduationIcon, PresenterIcon, SearchIcon, UniversityIcon } from "@/components/icons";
import { PlanPicker } from "@/components/onboarding/PlanPicker";
import { StepProgress } from "@/components/onboarding/StepProgress";
import { UniversitySignup } from "@/components/university/UniversitySignup";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { MESSAGES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT, type AccountChoice, type Sector } from "@/lib/onboard-text";
import type { Interval } from "@/lib/admin-org-api";
import { UNI_TEXT } from "@/lib/uni-text";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type IconType = (p: { className?: string }) => React.ReactNode;
// Academic covers students, researchers, lecturers and universities; Industry is one account type.
const CHOICES: { key: AccountChoice; Icon: IconType }[] = [
  { key: "student", Icon: GraduationIcon },
  { key: "researcher", Icon: SearchIcon },
  { key: "lecturer", Icon: PresenterIcon },
  { key: "institution", Icon: UniversityIcon },
  { key: "industry", Icon: BriefcaseIcon },
];
const ACADEMIC = CHOICES.filter((c) => c.key !== "industry");
const SECTORS: { key: Sector; Icon: IconType }[] = [
  { key: "academic", Icon: GraduationIcon },
  { key: "industry", Icon: BriefcaseIcon },
];

type Stage = "type" | "details" | "plan";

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

/** A large selectable card (one radio of a group). */
function ChoiceCard({
  name,
  value,
  selected,
  onSelect,
  Icon,
  title,
  points,
  compact,
}: {
  name: string;
  value: string;
  selected: boolean;
  onSelect: () => void;
  Icon: IconType;
  title: string;
  points: string[];
  compact?: boolean;
}) {
  return (
    <label
      className={`relative flex cursor-pointer gap-4 rounded-2xl border-2 bg-white transition-all duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover has-[:focus-visible]:ring-offset-2 ${
        compact ? "p-4" : "p-5"
      } ${selected ? "border-primary-hover shadow-lift" : "border-line hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"}`}
    >
      <input type="radio" name={name} value={value} checked={selected} onChange={onSelect} className="sr-only" />
      <span
        aria-hidden
        className={`grid shrink-0 place-items-center rounded-xl transition-colors ${compact ? "size-10" : "size-12"} ${
          selected ? "bg-primary-hover text-white" : "bg-tint text-primary-hover"
        }`}
      >
        <Icon className={compact ? "size-5" : "size-6"} />
      </span>
      <span className="min-w-0 pe-6">
        <span className={`block font-display leading-snug ${compact ? "text-base" : "text-lg"}`}>{title}</span>
        <span className="mt-1.5 block space-y-1 text-sm text-muted">
          {points.map((p) => (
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
}

/** Step 1: Academic or Industry (like /pricing); Academic then asks student, researcher, lecturer or university. */
function AccountTypeStep({
  value,
  onChange,
  onNext,
}: {
  value: AccountChoice | null;
  onChange: (v: AccountChoice | null) => void;
  onNext: () => void;
}) {
  const { t, locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const [sector, setSector] = useState<Sector | null>(value ? (value === "industry" ? "industry" : "academic") : null);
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
          {SECTORS.map(({ key, Icon }) => (
            <ChoiceCard
              key={key}
              name="sector"
              value={key}
              selected={sector === key}
              onSelect={() => {
                setSector(key);
                onChange(key === "industry" ? "industry" : value && value !== "industry" ? value : null);
              }}
              Icon={Icon}
              title={o.type.sectors[key].title}
              points={o.type.sectors[key].points}
            />
          ))}
        </div>
      </fieldset>

      {sector === "academic" && (
        <fieldset className="step-enter mt-8">
          <legend className="mb-3 text-sm font-semibold text-primary">{o.type.whichAcademic}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {ACADEMIC.map(({ key, Icon }) => (
              <ChoiceCard
                key={key}
                name="account_type"
                value={key}
                selected={value === key}
                onSelect={() => onChange(key)}
                Icon={Icon}
                title={o.type.cards[key].title}
                points={o.type.cards[key].points}
                compact
              />
            ))}
          </div>
        </fieldset>
      )}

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

export default function RegisterPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("type");
  const [choice, setChoice] = useState<AccountChoice | null>(null);
  const [registering, setRegistering] = useState(false);
  const [uniStep, setUniStep] = useState(0);
  // Set from /pricing links: /register?type=institution&plan=<slug>&period=year. Yearly by default, like /pricing.
  const [wanted, setWanted] = useState<{ plan: string; period: Interval }>({ plan: "", period: "year" });

  useEffect(() => {
    const id = setTimeout(() => {
      const q = new URLSearchParams(window.location.search);
      const type = q.get("type") as AccountChoice | null;
      if (type && CHOICES.some((c) => c.key === type)) {
        setChoice(type);
        setStage("details");
      }
      setWanted({ plan: q.get("plan") ?? "", period: q.get("period") === "month" ? "month" : "year" });
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const institution = choice === "institution";
  const u = UNI_TEXT[locale].steps;
  // Universities: type → university & admin → plan & billing → trial or payment.
  const steps = institution ? [o.steps.type, u.university, u.plan, u.payment] : [o.steps.type, o.steps.details, o.steps.plan];
  const current = institution && stage === "details" ? 1 + uniStep : { type: 0, details: 1, plan: 2 }[stage];

  // Still signed in (and not a brand-new account on step 3): offer to continue or sign out first.
  if (user && stage !== "plan" && !registering) return <SignedInNotice mode="register" />;

  return (
    <div className="space-y-10">
      <StepProgress steps={steps} current={current} caption={o.stepOf(current + 1, steps.length)} />

      {/* Keyed by stage only: the university steps keep their answers in UniversitySignup. */}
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
          <UniversitySignup
            step={uniStep}
            onStep={setUniStep}
            onBack={() => setStage("type")}
            onStart={setRegistering}
            initialPlan={wanted.plan}
            initialPeriod={wanted.period}
          />
        )}

        {stage === "plan" && user && (
          <PlanPicker
            finishHref={afterSignIn()}
            onLater={() => router.replace(afterSignIn())}
            initialPeriod={wanted.period}
            initialPlan={wanted.plan}
          />
        )}
        {stage === "plan" && !user && <p className="text-center text-muted">…</p>}

      </div>
    </div>
  );
}
