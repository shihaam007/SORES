"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
    if (user) router.replace("/dashboard");
  }, [user, router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      await login(String(form.get("email")), String(form.get("password")));
      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? t.login.invalid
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
      <h1 className="font-display text-2xl font-bold text-navy">{t.login.title}</h1>
      <p className="mt-1 text-sm text-muted">{t.login.subtitle}</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Input label={t.login.email} id="email" name="email" type="email" autoComplete="email" dir="ltr" required />
        <Input
          label={t.login.password}
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
        />
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? t.login.pending : t.login.submit}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        {t.login.noAccount}{" "}
        <Link href="/register" className="font-medium text-iris hover:underline">
          {t.login.signUp}
        </Link>
      </p>
    </>
  );
}
