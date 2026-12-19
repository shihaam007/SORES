"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const allowed = user?.role === "super_admin";

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/login");
    else if (!allowed) router.replace("/dashboard");
  }, [loading, user, allowed, router]);

  if (loading || !allowed) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">{t.common.loading}</div>;
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-line bg-page/90 px-4 py-3 backdrop-blur sm:px-8">
        <Logo href="/admin" />
        <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-white">Super Admin</span>
        <nav className="ms-4 hidden gap-1 text-sm sm:flex">
          <Link href="/admin" className="rounded-lg bg-highlight/60 px-3 py-1.5 font-medium text-primary">
            Overview
          </Link>
          <Link href="/dashboard" className="rounded-lg px-3 py-1.5 text-muted hover:bg-soft hover:text-primary">
            App →
          </Link>
        </nav>
        <div className="ms-auto flex items-center gap-3">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="text-sm text-muted transition-colors hover:text-primary"
          >
            {t.appNav.logout}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-8">{children}</main>
    </div>
  );
}
