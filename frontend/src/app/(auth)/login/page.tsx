"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorNote, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { login, user } = useAuth();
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
        err instanceof Error && err.message.includes("No active account")
          ? "Email-ka ama password-ka waa khalad."
          : err instanceof Error
            ? err.message
            : "Khalad ayaa dhacay.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="font-display text-2xl font-bold text-navy">Ku soo dhawoow</h1>
      <p className="mt-1 text-sm text-muted">Gal akoonkaaga SORES.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Input label="Email" id="email" name="email" type="email" autoComplete="email" required />
        <Input
          label="Password"
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Waa la galayaa…" : "Gal"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Akoon ma lihid?{" "}
        <Link href="/register" className="font-medium text-iris hover:underline">
          Is-diiwaangeli
        </Link>
      </p>
    </>
  );
}
