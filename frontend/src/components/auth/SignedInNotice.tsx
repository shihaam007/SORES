"use client";

import Link from "next/link";
import { initials } from "@/components/auth/AccountMenu";
import { Button, buttonClass } from "@/components/ui";
import { ACCOUNT_TEXT } from "@/lib/account-text";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

/**
 * Shown on /login and /register to someone who is still signed in, instead of silently
 * redirecting: continue with this account, or sign out first to use / create another one.
 */
export function SignedInNotice({ mode }: { mode: "login" | "register" }) {
  const { user, logout } = useAuth();
  const { locale } = useLocale();
  const a = ACCOUNT_TEXT[locale];
  if (!user) return null;
  const home = user.onboarding_completed === false ? "/onboarding" : user.role === "super_admin" ? "/admin" : "/dashboard";
  return (
    <div className="step-enter mx-auto max-w-md text-center">
      <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-accent font-display text-lg font-bold text-on-accent">
        {initials(user.full_name)}
      </span>
      <h1 className="mt-5 font-display text-[26px] leading-tight">{a.already(user.full_name)}</h1>
      <p className="mt-1 text-sm text-muted" dir="ltr">
        {user.email}
      </p>
      <p className="mt-4 text-sm text-muted">{a.alreadyBody}</p>
      <div className="mt-8 flex flex-col gap-3">
        <Link href={home} className={buttonClass("primary", "lg")}>
          {a.continueAs(user.full_name)}
        </Link>
        {/* Logging out here keeps this page: the sign-in / sign-up form then shows. */}
        <Button variant="outline" size="lg" onClick={() => logout()}>
          {mode === "login" ? a.useAnother : a.createAnother}
        </Button>
      </div>
    </div>
  );
}
