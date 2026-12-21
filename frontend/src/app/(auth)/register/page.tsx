"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { MESSAGES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

const FIELDS = ["full_name", "email", "password", "confirm"] as const;
type Field = (typeof FIELDS)[number];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-red-700">
      {message}
    </p>
  );
}

export default function RegisterPage() {
  const { register, user } = useAuth();
  const { t, locale } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [accountType, setAccountType] = useState<"student" | "researcher">("student");

  useEffect(() => {
    if (user && !success) router.replace(afterSignIn());
  }, [user, success, router]);

  function validate(v: Record<Field, string>) {
    const errs: Partial<Record<Field, string>> = {};
    if (!v.full_name.trim()) errs.full_name = t.auth.nameRequired;
    if (!EMAIL_RE.test(v.email.trim())) errs.email = t.auth.emailInvalid;
    if (v.password.length < 8) errs.password = t.auth.passwordShort;
    if (v.confirm !== v.password) errs.confirm = t.auth.passwordMismatch;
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
    try {
      setSuccess(true);
      await register({
        full_name: values.full_name.trim(),
        email: values.email.trim(),
        password: values.password,
        locale,
        account_type: accountType,
      });
      setTimeout(() => router.replace(afterSignIn()), 900);
    } catch (err) {
      const message = err instanceof Error ? err.message : t.common.error;
      // Django translates its built-in errors; this SORES message only exists in English there.
      setSuccess(false);
      setError(message === MESSAGES.en.auth.emailTaken ? t.auth.emailTaken : message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-center font-display text-[32px] leading-[1.1]">{t.auth.signUpTitle}</h1>
      <p className="mt-2 text-center text-sm text-muted">{t.auth.signUpSubtitle}</p>

      <div className="mt-8">
        <OAuthButtons />
      </div>
      <OrDivider />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-primary">{t.auth.accountType}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["student", "researcher"] as const).map((type) => (
              <label
                key={type}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2.5 text-center text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                  accountType === type
                    ? "border-accent bg-highlight/60 text-primary"
                    : "border-line bg-white text-muted hover:border-primary/30 hover:text-primary"
                }`}
              >
                <input
                  type="radio"
                  name="account_type"
                  value={type}
                  checked={accountType === type}
                  onChange={() => setAccountType(type)}
                  className="sr-only"
                />
                {t.roles[type]}
              </label>
            ))}
          </div>
        </fieldset>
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
        {success && !error && !pending && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {t.auth.signUpSuccess}
          </p>
        )}
        <Button type="submit" size="lg" disabled={pending || (success && !error)} className="w-full">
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
