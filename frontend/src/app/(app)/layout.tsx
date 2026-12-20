"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookmarkIcon,
  ChatIcon,
  FolderIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  RepoIcon,
  ShieldIcon,
  UserIcon,
} from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { useLocale } from "@/lib/locale";

type NavKey = "dashboard" | "repositories" | "chat" | "projects" | "saved" | "profile";
type NavItem = { href: string; key: NavKey; Icon: (p: { className?: string }) => React.ReactNode };

const NAV_GROUPS: { label: "workspace" | "research"; items: NavItem[] }[] = [
  {
    label: "workspace",
    items: [
      { href: "/dashboard", key: "dashboard", Icon: HomeIcon },
      { href: "/repositories", key: "repositories", Icon: RepoIcon },
      { href: "/chat", key: "chat", Icon: ChatIcon },
    ],
  },
  {
    label: "research",
    items: [
      { href: "/projects", key: "projects", Icon: FolderIcon },
      { href: "/saved", key: "saved", Icon: BookmarkIcon },
    ],
  },
];

const ACCOUNT_ITEM: NavItem = { href: "/settings", key: "profile", Icon: UserIcon };

const linkClass = (active: boolean) =>
  `relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
    active
      ? "bg-white/[0.08] font-medium text-white before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-full before:bg-accent [&>svg]:text-accent"
      : "text-white/65 hover:bg-white/[0.05] hover:text-white"
  }`;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col">
      <div className="px-2">
        <Logo href="/dashboard" tone="light" />
      </div>

      <Link
        href="/search"
        onClick={() => {
          window.dispatchEvent(new Event(NEW_SEARCH_EVENT));
          onNavigate?.();
        }}
        className={buttonClass("primary", "md", "mt-8 w-full justify-start")}
      >
        <PlusIcon className="size-4" />
        {t.appNav.newSearch}
      </Link>

      <nav className="mt-6 flex-1 space-y-5 overflow-y-auto">
        {user?.role === "super_admin" && (
          <Link
            href="/admin"
            onClick={onNavigate}
            aria-current={pathname.startsWith("/admin") ? "page" : undefined}
            className={linkClass(pathname.startsWith("/admin"))}
          >
            <ShieldIcon className="size-[18px]" />
            {t.appNav.admin}
          </Link>
        )}
        {[...NAV_GROUPS, { label: "account" as const, items: [ACCOUNT_ITEM] }].map((group) => (
          <div key={group.label}>
            {group.label !== "account" && (
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/35 rtl:tracking-normal">
                {t.appNav[group.label]}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ href, key, Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={linkClass(active)}
                  >
                    <Icon className="size-[18px]" />
                    {t.appNav[key]}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {user && (
        <div className="mt-4 border-t border-white/10 pt-4">
          <div className="flex items-center gap-3 rounded-lg px-2 py-1">
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-display text-sm font-bold text-on-accent"
            >
              {initials(user.full_name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-white">{user.full_name}</span>
              <span className="block truncate text-xs text-white/55">{t.roles[user.role]}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-white/65 transition-colors hover:bg-white/[0.05] hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <LogoutIcon className="size-[18px] rtl:-scale-x-100" />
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

