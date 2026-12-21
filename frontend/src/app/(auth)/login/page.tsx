"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { SignedInNotice } from "@/components/auth/SignedInNotice";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { useLocale } from "@/lib/locale";

export default function LoginPage() {
  const { login, user } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      setSuccess(true);
      const me = await login(String(form.get("email")).trim(), String(form.get("password")));
      setTimeout(() => router.replace(afterSignIn(me.role)), 600);
    } catch (err) {
      setSuccess(false);
      setError(
        err instanceof ApiError && err.status === 401
          ? t.auth.invalid
          : err instanceof Error
            ? err.message
            : t.common.error,
      );
    } finally {
      setPending(false);
    }
  }

  // Still signed in: offer to continue or sign out first (switch account) instead of redirecting.
  if (user && !success) return <SignedInNotice mode="login" />;

  return (
    <>
      <h1 className="text-center font-display text-[32px] leading-[1.1]">{t.auth.signInTitle}</h1>
      <p className="mt-2 text-center text-sm text-muted">{t.auth.signInSubtitle}</p>

      <div className="mt-8">
        <OAuthButtons />
      </div>
      <OrDivider />

      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t.auth.email} id="email" name="email" type="email" autoComplete="email" dir="ltr" required />
        <PasswordInput
          label={t.auth.password}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          id="password"
          name="password"
          autoComplete="current-password"
          dir="ltr"
          required
        />
        <ErrorNote message={error} />
        {success && !error && !pending && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {t.auth.signInSuccess}
          </p>
        )}
        <Button type="submit" size="lg" disabled={pending || (success && !error)} className="w-full">
          {pending ? t.auth.signInPending : t.auth.signInSubmit}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.noAccount}{" "}
        <Link href="/register" className="font-medium text-primary underline-offset-2 hover:text-primary-hover hover:underline">
          {t.auth.signUpLink}
        </Link>
      </p>
      <LegalNote />
    </>
  );
}
