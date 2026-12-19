"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

const NAV = [
  { href: "/dashboard", key: "search", icon: "⌕" },
  { href: "/projects", key: "projects", icon: "▤" },
  { href: "/forms", key: "forms", icon: "☰" },
  { href: "/library", key: "library", icon: "❐" },
  { href: "/groups", key: "groups", icon: "◎" },
  { href: "/repository", key: "repository", icon: "⌂" },
] as const;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">{t.common.loading}</div>;
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-navy px-4 py-6 text-white">
        <div className="px-2">
          <Logo dark />
        </div>
        <nav className="mt-8 flex-1 space-y-1">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${
                  active ? "bg-iris text-white" : "text-white/70 hover:bg-navy-light hover:text-white"
                }`}
              >
                <span aria-hidden className="w-4 text-center">
                  {item.icon}
                </span>
                {t.nav[item.key]}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 px-2 pt-4">
          <p className="truncate text-sm font-medium">{user.full_name}</p>
          <p className="truncate text-xs text-white/60">{t.roles[user.role]}</p>
          <button
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="mt-3 text-xs text-white/60 hover:text-white"
          >
            {t.nav.logout}
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden">
        <header className="flex justify-end border-b border-line px-8 py-3">
          <LanguageSwitcher />
        </header>
        {children}
      </main>
    </div>
  );
}
