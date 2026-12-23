"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { takeLogoutTarget, useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

/**
 * Checkout is its own page, apart from the dashboard: no sidebar or app header, only the logo, the
 * language and the account. Signed-out visitors go to sign in, as in the app.
 */
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace(takeLogoutTarget() ?? "/login");
    else if (user && user.onboarding_completed === false) router.replace("/onboarding");
  }, [loading, user, router]);

  if (loading || !user || user.onboarding_completed === false) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">{t.common.loading}</div>;
  }

  return (
    <div className="min-h-dvh bg-page">
      <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <Logo href={user.role === "super_admin" ? "/admin" : "/dashboard"} />
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />
          <AccountMenu />
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
