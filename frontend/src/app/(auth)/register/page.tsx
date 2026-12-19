"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ErrorNote, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const { register, user } = useAuth();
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
      });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Khalad ayaa dhacay.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="font-display text-2xl font-bold text-navy">Samee akoon</h1>
      <p className="mt-1 text-sm text-muted">Bilaash ah. Ku bilow cilmi-baaristaada maanta.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Input label="Magaca oo buuxa" id="full_name" name="full_name" autoComplete="name" required />
        <Input label="Email" id="email" name="email" type="email" autoComplete="email" required />
        <Input
          label="Password (ugu yaraan 8 xaraf)"
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Waa la abuurayaa…" : "Is-diiwaangeli"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Akoon ma leedahay?{" "}
        <Link href="/login" className="font-medium text-iris hover:underline">
          Gal
        </Link>
      </p>
    </>
  );
}
