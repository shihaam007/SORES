"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { Button, ErrorNote, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { MESSAGES } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

export default function RegisterPage() {
  const { register, user } = useAuth();
  const { t, locale } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      await register({
        full_name: String(form.get("full_name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
        locale,
      });
      router.replace("/dashboard");
    } catch (err) {
      const message = err instanceof Error ? err.message : t.common.error;
      // Django translates its built-in errors; this SORES message only exists in English there.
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

      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t.auth.fullName} id="full_name" name="full_name" autoComplete="name" required />
        <Input label={t.auth.email} id="email" name="email" type="email" autoComplete="email" dir="ltr" required />
        <Input
          label={t.auth.passwordHint}
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          dir="ltr"
          required
        />
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending} className="w-full">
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
