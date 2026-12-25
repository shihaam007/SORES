"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { SignedInNotice } from "@/components/auth/SignedInNotice";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";
import { readPlanChoice, tierName, type PlanChoice } from "@/lib/plan-choice";
import { MESSAGES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELDS = ["email", "password", "confirm", "phone"] as const;
// International format: + (or 00), country code, number. Spaces, dashes, dots and brackets are fine.
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;
const cleanPhone = (v: string) => v.trim().replace(/[\s\-().]/g, "").replace(/^00/, "+");
type Field = (typeof FIELDS)[number];

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-red-700">
      {message}
    </p>
  );
}

/**
 * Sign-up is just an email and a password. The account starts on the Free plan and goes straight to the
 * dashboard; Upgrade there leads to /pricing, then checkout.
 */
export default function RegisterPage() {
  const { register, user, loading } = useAuth();
  const { t, locale } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [pending, setPending] = useState(false);
  // Set before the account exists so the "already signed in" notice does not flash on success.
  const [registering, setRegistering] = useState(false);

  function validate(v: Record<Field, string>) {
    const errs: Partial<Record<Field, string>> = {};
    if (!EMAIL_RE.test(v.email.trim())) errs.email = t.auth.emailInvalid;
    if (v.password.length < 8) errs.password = t.auth.passwordShort;
    if (v.confirm !== v.password) errs.confirm = t.auth.passwordMismatch;
    if (v.phone.trim() && !PHONE_RE.test(cleanPhone(v.phone))) errs.phone = t.auth.whatsappInvalid;
    return errs;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const values = Object.fromEntries(FIELDS.map((f) => [f, String(form.get(f) ?? "")])) as Record<Field, string>;
    const errs = validate(values);
    setFieldErrors(errs);
    setError(null);
    if (Object.keys(errs).length) return;
    setPending(true);
    setRegistering(true);
    try {
      // The account starts on the Free plan: straight to the personal dashboard (or, when a paid plan was
      // picked on /pricing first, on to /plan and checkout).
      const me = await register({ email: values.email.trim(), password: values.password, locale, phone: values.phone.trim() ? cleanPhone(values.phone) : undefined });
      router.replace(afterSignIn(me));
    } catch (err) {
      setRegistering(false);
      setPending(false);
      const message = err instanceof Error ? err.message : t.common.error;
      // Django translates its built-in errors; this SORES message only exists in English there.
      setError(message === MESSAGES.en.auth.emailTaken ? t.auth.emailTaken : message);
    }
  }

  // A plan picked on /pricing: shown here, and someone already signed in goes straight on with it.
  const [choice, setChoice] = useState<PlanChoice | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setChoice(readPlanChoice()), 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (user && choice && !registering) router.replace(afterSignIn(user));
  }, [user, choice, registering, router]);
  const chosenText = ONBOARDING_TEXT[locale].chosen;

  if (loading || (user && choice && !registering)) return <p className="py-16 text-center text-sm text-muted">…</p>;
  // Still signed in: offer to continue or sign out first (switch account) instead of redirecting.
  if (user && !registering) return <SignedInNotice mode="register" />;

  return (
    <>
      <h1 className="text-center font-display text-[32px] leading-[1.1]">{t.auth.signUpTitle}</h1>
      {choice && (
        <p className="mt-4 flex justify-center">
          <span className="rounded-full border border-accent bg-highlight/40 px-4 py-1.5 text-sm font-semibold text-accent">
            {chosenText.signingUpFor(tierName(choice.key), chosenText.sectors[choice.segment])}
          </span>
        </p>
      )}
      <p className="mt-2 text-center text-sm text-muted">{t.auth.signUpSubtitle}</p>

      <div className="mt-8">
        <OAuthButtons onBusy={setRegistering} />
      </div>
      <OrDivider />

      <form
        onSubmit={onSubmit}
        onInput={(e) => {
          const name = (e.target as HTMLInputElement).name as Field;
          setFieldErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
        }}
        className="space-y-4"
        noValidate
      >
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
        <div>
          <Input
            label={t.auth.whatsapp}
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+252 61 234 5678"
            dir="ltr"
            aria-invalid={!!fieldErrors.phone}
            aria-describedby={fieldErrors.phone ? "phone-error" : "phone-hint"}
          />
          {fieldErrors.phone ? (
            <FieldError id="phone-error" message={fieldErrors.phone} />
          ) : (
            <p id="phone-hint" className="mt-1.5 text-xs text-muted">{t.auth.whatsappHint}</p>
          )}
        </div>
        <ErrorNote message={error} />
        <Button type="submit" size="lg" disabled={pending} className="w-full">
          {pending ? t.auth.signUpPending : t.auth.signUpSubmit}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.haveAccount}{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-2 hover:text-primary-hover hover:underline">
          {t.auth.signInLink}
        </Link>
      </p>
      <LegalNote />
    </>
  );
}
