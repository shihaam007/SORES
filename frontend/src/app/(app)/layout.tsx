"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookIcon,
  BookmarkIcon,
  ChatIcon,
  CheckListIcon,
  FolderIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  SettingsIcon,
  ShieldIcon,
} from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { useLocale } from "@/lib/locale";
import { canReview } from "@/lib/research-api";
import { RS_TEXT } from "@/lib/rs-text";

const NAV = [
  { href: "/projects", key: "projects", Icon: FolderIcon },
  { href: "/saved", key: "saved", Icon: BookmarkIcon },
  { href: "/settings", key: "settings", Icon: SettingsIcon },
] as const;

// Research + support links (labels from RS_TEXT). "Reviews" only for supervisors / university admins.
const RS_NAV = [
  { href: "/research", key: "research", Icon: BookIcon },
  { href: "/reviews", key: "reviews", Icon: CheckListIcon },
  { href: "/support", key: "support", Icon: ChatIcon },
] as const;

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { t, locale } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const rsNav = RS_NAV.filter(
    (item) => item.key !== "reviews" || (canReview(user?.permissions) && user?.role !== "super_admin"),
  ).map((item) => ({ ...item, label: RS_TEXT[locale].nav[item.key] }));
  const links = [
    ...NAV.map((item) => ({ ...item, label: t.appNav[item.key] as string })),
    ...rsNav,
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="px-2">
        <Logo href="/dashboard" tone="light" />
      </div>

      <Link
        href="/dashboard"
        onClick={() => {
          window.dispatchEvent(new Event(NEW_SEARCH_EVENT));
          onNavigate?.();
        }}
        className={buttonClass("primary", "md", "mt-8 w-full justify-start")}
      >
        <PlusIcon className="size-4" />
        {t.appNav.newSearch}
      </Link>

      <nav className="mt-6 flex-1 space-y-0.5">
        {user?.role === "super_admin" && (
          <Link
            href="/admin"
            onClick={onNavigate}
            aria-current={pathname.startsWith("/admin") ? "page" : undefined}
            className={`mb-2 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              pathname.startsWith("/admin")
                ? "bg-accent/15 font-medium text-accent"
                : "text-white/65 hover:bg-white/[0.06] hover:text-white"
            }`}
          >
            <ShieldIcon className="size-[18px]" />
            {t.appNav.admin}
          </Link>
        )}
        {links.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active ? "bg-accent/15 font-medium text-accent" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Icon className="size-[18px]" />
              {label}
            </Link>
          );
        })}
      </nav>

      {user && (
        <div className="border-t border-white/10 px-2 pt-4">
          <p className="truncate text-sm font-medium text-white">{user.full_name}</p>
          <p className="truncate text-xs text-white/55">{t.roles[user.role]}</p>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="mt-3 inline-flex items-center gap-2 rounded-md text-sm text-white/65 transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <LogoutIcon className="size-4 rtl:-scale-x-100" />
            {t.appNav.logout}
          </button>
        </div>
      )}
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">{t.common.loading}</div>;
  }

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 bg-ink px-4 py-6 lg:block print:hidden">
        <SidebarContent />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden print:hidden">
          <button
            type="button"
            aria-label={t.common.closeMenu}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-ink/50"
          />
          <aside
            id="app-drawer"
            className="absolute inset-y-0 start-0 w-72 max-w-[85vw] bg-ink px-4 py-6 shadow-lift"
          >
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-page/90 px-4 py-3 backdrop-blur sm:px-8 print:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="app-drawer"
            aria-label={t.common.openMenu}
            className="grid size-10 place-items-center rounded-lg border border-line bg-white transition-colors hover:bg-soft lg:hidden"
          >
            <MenuIcon />
          </button>
          <div className="lg:hidden">
            <Logo href="/dashboard" />
          </div>
          <div className="ms-auto">
            <LanguageSwitcher />
          </div>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}

