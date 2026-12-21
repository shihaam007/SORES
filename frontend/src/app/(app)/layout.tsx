"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BellIcon,
  BookIcon,
  BookmarkIcon,
  ChatIcon,
  CheckListIcon,
  FolderIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  RepoIcon,
  ShieldIcon,
  SparkIcon,
  UniversityIcon,
  UserIcon,
} from "@/components/icons";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { PlanBanner } from "@/components/onboarding/PlanBanner";
import { UniversityBanner } from "@/components/university/UniversityBanner";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { adminNav } from "@/lib/admin-nav";
import { takeLogoutTarget, useAuth } from "@/lib/auth";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { useLocale } from "@/lib/locale";
import { canManageUniversity } from "@/lib/reports-api";
import { canReview } from "@/lib/research-api";
import { RN_TEXT } from "@/lib/rn-text";
import { RS_TEXT } from "@/lib/rs-text";

type NavLink = { href: string; label: string; Icon: (p: { className?: string }) => React.ReactNode };
type NavGroup = {
  id: string;
  label: string | null;
  /** A heading row with an icon (the Super Admin's "Admin"); its items are indented under it. */
  parent?: { label: string; Icon: NavLink["Icon"] };
  items: NavLink[];
};

/** "/admin" (Overview) is only active on itself; every other link also covers its sub-pages. */
const isActive = (pathname: string, href: string) =>
  pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));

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

// Research + support links (labels from RS_TEXT). "Reviews" only for supervisors / university admins.
const RS_NAV = [
  { href: "/research", key: "research", Icon: BookIcon },
  { href: "/reviews", key: "reviews", Icon: CheckListIcon },
  { href: "/support", key: "support", Icon: ChatIcon },
] as const;

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { t, locale } = useLocale();
  const pathname = usePathname();
  const superAdmin = user?.role === "super_admin";
  const rsNav = RS_NAV.filter(
    (item) => item.key !== "reviews" || (canReview(user?.permissions) && user?.role !== "super_admin"),
  ).map((item) => ({ ...item, label: RS_TEXT[locale].nav[item.key] }));
  // The Super Admin works only in the admin area: no workspace or research sections.
  const adminGroups: NavGroup[] = [
    { id: "admin", label: null, parent: { label: t.appNav.admin, Icon: ShieldIcon }, items: adminNav(locale) },
    { id: "account", label: null, items: [{ href: "/account", label: t.appNav.profile, Icon: UserIcon }] },
  ];
  const userGroups: NavGroup[] = [
    {
      id: "workspace",
      label: t.appNav.workspace,
      items: [
        { href: "/dashboard", label: t.appNav.dashboard, Icon: HomeIcon },
        { href: "/repositories", label: t.appNav.repositories, Icon: RepoIcon },
        { href: "/chat", label: t.appNav.chat, Icon: SparkIcon },
      ],
    },
    {
      id: "research",
      label: t.appNav.research,
      items: [
        { href: "/projects", label: t.appNav.projects, Icon: FolderIcon },
        { href: "/saved", label: t.appNav.saved, Icon: BookmarkIcon },
        ...rsNav,
      ],
    },
    {
      id: "account",
      label: null,
      items: [
        ...(canManageUniversity(user) || (user?.role === "inst_admin" && user.university)
          ? [{ href: "/university", label: RN_TEXT[locale].nav.university, Icon: UniversityIcon }]
          : []),
        { href: "/notifications", label: RN_TEXT[locale].nav.notifications, Icon: BellIcon },
        { href: "/account", label: t.appNav.profile, Icon: UserIcon },
      ],
    },
  ];
  const groups = superAdmin ? adminGroups : userGroups;

  return (
    <div className="flex h-full flex-col">
      <div className="px-2">
        <Logo href={superAdmin ? "/admin" : "/dashboard"} tone="light" />
      </div>

      {!superAdmin && (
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
      )}

      <nav className={`${superAdmin ? "mt-8" : "mt-6"} flex-1 space-y-5 overflow-y-auto`}>
        {groups.map((group) => (
          <div key={group.id}>
            {group.label && (
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/35 rtl:tracking-normal">
                {group.label}
              </p>
            )}
            {group.parent && (
              <p className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-white">
                <group.parent.Icon className="size-[18px] text-accent" />
                {group.parent.label}
              </p>
            )}
            <div className={`space-y-0.5 ${group.parent ? "ms-[18px] border-s border-white/10 ps-2" : ""}`}>
              {group.items.map(({ href, label, Icon }) => {
                const active = isActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={linkClass(active)}
                  >
                    <Icon className="size-[18px]" />
                    {label}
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
            onClick={() => logout("/")}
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
    // replace(): the signed-in page leaves the history, so Back cannot bring it back.
    if (!loading && !user) router.replace(takeLogoutTarget() ?? "/login");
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
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b sm:gap-3 border-line bg-page/90 px-4 py-3 backdrop-blur sm:px-8 print:hidden">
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
            <Logo href={user.role === "super_admin" ? "/admin" : "/dashboard"} />
          </div>
          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            <NotificationBell />
            <LanguageSwitcher compact />
            <AccountMenu />
          </div>
        </header>
        <PlanBanner />
        <UniversityBanner />
        <main>{children}</main>
      </div>
    </div>
  );
}

