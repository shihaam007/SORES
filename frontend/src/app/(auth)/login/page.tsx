"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { Button, ErrorNote, Input } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

export default function LoginPage() {
  const { login, user } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (user) router.replace(user.role === "super_admin" ? "/admin" : "/dashboard");
  }, [user, router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      const me = await login(String(form.get("email")), String(form.get("password")));
      router.replace(me.role === "super_admin" ? "/admin" : "/dashboard");
    } catch (err) {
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
        <Input
          label={t.auth.password}
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
        />
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending} className="w-full">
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
