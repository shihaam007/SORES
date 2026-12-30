"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookIcon,
  BookmarkIcon,
  LibraryIcon,
  CheckListIcon,
  ChevronDownIcon,
  FormIcon,
  GraduationIcon,
  LockIcon,
  LogoutIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SidebarIcon,
  SparkIcon,
  UniversityIcon,
  UserIcon,
} from "@/components/icons";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { RecentChats } from "@/components/chat/RecentChats";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { PlanBanner } from "@/components/onboarding/PlanBanner";
import { UniversityBanner } from "@/components/university/UniversityBanner";
import { Logo, RobotMark } from "@/components/Logo";
import { adminNav } from "@/lib/admin-nav";
import { choosesOwnPlan } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { takeLogoutTarget, useAuth } from "@/lib/auth";
import { setActiveChat } from "@/lib/chat";
import { NEW_SEARCH_EVENT } from "@/lib/events";
import { useLocale } from "@/lib/locale";
import { canManageUniversity } from "@/lib/reports-api";
import { canReview } from "@/lib/research-api";
import { RN_TEXT } from "@/lib/rn-text";
import { RS_TEXT } from "@/lib/rs-text";
import { FORMS_TEXT } from "@/lib/forms-text";
import { LIBRARY_TEXT } from "@/lib/library-text";
import { THESIS_ACCESS_EVENT, thesisApi, type ThesisAccessState } from "@/lib/thesis-api";
import { THESIS_TEXT } from "@/lib/thesis-text";

type NavLink = {
  href: string;
  label: string;
  Icon: (p: { className?: string }) => React.ReactNode;
  /** Sub-pages, listed under the link while one of them is open. */
  children?: { href: string; label: string }[];
  /** Small tag after the label (e.g. a lock and price for a paid feature). */
  badge?: string;
};

type NavGroup = { id: string; label: string | null; items: NavLink[] };

const COLLAPSED_KEY = "sores.sidebar.collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false; // server render, or storage blocked
  }
}

const linkClass = (active: boolean, collapsed: boolean) =>
  `flex h-10 items-center gap-3 rounded-lg ${collapsed ? "justify-center" : "px-3"} text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
    active
      ? "bg-highlight/70 font-medium text-accent"
      : "text-primary hover:bg-highlight/40 [&>svg]:text-muted"
  }`;

// Research + support links (labels from RS_TEXT). "Reviews" only for supervisors / university admins.
const RS_NAV = [
  { href: "/research", key: "research", Icon: BookIcon },
  { href: "/reviews", key: "reviews", Icon: CheckListIcon },
] as const;

/** `onToggle` adds the collapse button (desktop); `collapsed` shows icons only. */
function SidebarContent({
  collapsed = false,
  onNavigate,
  onToggle,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  onToggle?: () => void;
}) {
  const { user, logout } = useAuth();
  const { t, locale } = useLocale();
  const pathname = usePathname();
  // Sub-menus (e.g. Subscriptions) start closed; the arrow opens them.
  const [openMenus, setOpenMenus] = useState<string[]>([]);
  const toggleMenu = (href: string) =>
    setOpenMenus((open) => (open.includes(href) ? open.filter((h) => h !== href) : [...open, href]));
  const isAdmin = user?.role === "super_admin";
  // Recent chats: the research workspace only, and not in the icons-only sidebar.
  const showRecent = !!user && !isAdmin && !collapsed;
  const home = isAdmin ? "/admin" : "/dashboard";
  // AI Thesis Agent: a paid feature shown to everyone, locked (with its price) until bought or granted.
  const [thesis, setThesis] = useState<ThesisAccessState | null>(null);
  useEffect(() => {
    if (!user || isAdmin) return;
    let alive = true;
    const load = () =>
      thesisApi
        .access()
        .then((a) => alive && setThesis(a))
        .catch(() => alive && setThesis(null));
    load();
    window.addEventListener(THESIS_ACCESS_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(THESIS_ACCESS_EVENT, load);
    };
  }, [user, isAdmin]);
  const tx = THESIS_TEXT[locale];
  const thesisBadge = thesis && !thesis.has_access && !thesis.read_only ? tx.price(thesis.price, thesis.currency) : undefined;
  const rsNav = RS_NAV.filter((item) => item.key !== "reviews" || canReview(user?.permissions)).map((item) => ({ ...item, label: RS_TEXT[locale].nav[item.key] }));
  // The super admin runs the platform and sees only that; everyone else gets the research workspace.
  const adminGroups: NavGroup[] = [
    { id: "admin", label: null, items: adminNav(locale) },
    { id: "account", label: null, items: [{ href: "/account", label: t.appNav.profile, Icon: SettingsIcon }] },
  ];
  const workspaceGroups: NavGroup[] = [
    {
      id: "workspace",
      label: null,
      items: [
        { href: "/dashboard", label: t.appNav.new, Icon: PlusIcon },
        { href: "/search", label: t.appNav.search, Icon: SearchIcon },
        { href: "/forms", label: FORMS_TEXT[locale].nav, Icon: FormIcon },
        { href: "/scripts", label: { so: "Qorista Script-ka", en: "Script Studio", ar: "استوديو السيناريو" }[locale], Icon: CheckListIcon },
        { href: "/thesis", label: tx.nav, Icon: GraduationIcon, badge: thesisBadge },
      ],
    },
    {
      id: "research",
      label: t.appNav.research,
      items: [
        { href: "/saved", label: t.appNav.saved, Icon: BookmarkIcon },
        ...rsNav,
        { href: "/library", label: LIBRARY_TEXT[locale].nav, Icon: LibraryIcon },
      ],
    },
    {
      id: "account",
      label: null,
      items: [
        ...(canManageUniversity(user) || (user?.role === "inst_admin" && user.university)
          ? [{ href: "/university", label: RN_TEXT[locale].nav.university, Icon: UniversityIcon }]
          : []),
        { href: "/account", label: t.appNav.profile, Icon: UserIcon },
      ],
    },
  ];

  const groups = isAdmin ? adminGroups : workspaceGroups;

  const labelClass = collapsed ? "sr-only" : "truncate";
  const tip = (label: string) => (collapsed ? label : undefined);
  const toggleLabel = collapsed ? t.appNav.expandSidebar : t.appNav.collapseSidebar;

  return (
    <div className="flex h-full flex-col">
      <div className={`flex items-center gap-2 ${collapsed ? "flex-col" : "justify-between ps-2"}`}>
        {collapsed ? (
          <Link
            href={home}
            aria-label="SORES"
            className="grid size-10 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
          >
            <RobotMark className="w-8 text-logo" />
          </Link>
        ) : (
          <Logo href={home} />
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-label={toggleLabel}
            title={toggleLabel}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-highlight/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
          >
            <SidebarIcon className="size-5 rtl:-scale-x-100" />
          </button>
        )}
      </div>

      {/* Links scroll only on very short screens; Recent takes the rest and scrolls on its own. */}
      <nav className={`mt-6 min-h-0 shrink space-y-5 overflow-x-hidden overflow-y-auto ${showRecent ? "max-h-[60%]" : "flex-1"}`}>
        {groups.map((group) => (
          <div key={group.id}>
            {group.label && collapsed && <hr className="mx-2 mb-3 border-line" />}
            {group.label && !collapsed && (
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted rtl:tracking-normal">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ href, label, Icon, children, badge }) => {
                const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
                if (children && !collapsed) {
                  const open = openMenus.includes(href);
                  const menuId = `submenu-${href.replaceAll("/", "-")}`;
                  return (
                    <div key={href}>
                      <button
                        type="button"
                        onClick={() => toggleMenu(href)}
                        aria-expanded={open}
                        aria-controls={menuId}
                        className={`${linkClass(active, collapsed)} w-full text-start`}
                      >
                        <Icon className="size-[18px] shrink-0" />
                        <span className={`${labelClass} flex-1`}>{label}</span>
                        <ChevronDownIcon className={`size-4 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                      </button>
                      {open && (
                        <ul id={menuId} className="ms-[21px] mt-1 mb-1.5 space-y-0.5 border-s border-line ps-3">
                          {children.map((child) => {
                            const current = pathname === child.href;
                            return (
                              <li key={child.href}>
                                <Link
                                  href={child.href}
                                  onClick={() => onNavigate?.()}
                                  aria-current={current ? "page" : undefined}
                                  className={`flex h-8 items-center rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                                    current ? "bg-white font-medium text-accent shadow-soft" : "text-muted hover:bg-highlight/40 hover:text-primary"
                                  }`}
                                >
                                  {child.label}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                }
                const isNew = !isAdmin && href === "/dashboard";
                const link = (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => {
                      // Clears the search page even when we're already on it.
                      if (href === "/search") window.dispatchEvent(new Event(NEW_SEARCH_EVENT));
                      // "+ New" always starts a clean chat; the old one stays under Recent chats.
                      if (isNew && user) setActiveChat(user.id, null);
                      onNavigate?.();
                    }}
                    aria-current={active ? "page" : undefined}
                    title={tip(badge ? `${label} · ${tx.locked} ${badge}` : label)}
                    className={linkClass(active, collapsed)}
                  >
                    <Icon className="size-[18px] shrink-0" />
                    <span className={labelClass}>{label}</span>
                    {badge && !collapsed && (
                      <span className="ms-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-highlight px-2 py-0.5 text-[11px] font-semibold text-accent">
                        <LockIcon className="size-3" />
                        <span className="sr-only">{tx.locked}</span>
                        {badge}
                      </span>
                    )}
                  </Link>
                );
                // "+ New" stays in view if the links ever scroll.
                return isNew ? (
                  <div key={href} className="sticky top-0 z-10 bg-page">
                    {link}
                  </div>
                ) : (
                  link
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {showRecent && user && (
        <div className="mt-5 flex min-h-28 flex-1 flex-col border-t border-line pt-4">
          <RecentChats
            userId={user.id}
            text={{
              title: t.appNav.recentChats,
              options: t.appNav.chatOptions,
              del: t.appNav.deleteChat,
              empty: t.appNav.noChats,
              pin: t.appNav.pinChat,
              unpin: t.appNav.unpinChat,
              pinned: t.appNav.pinned,
              error: t.appNav.pinsError,
              retry: t.appNav.pinsRetry,
              rename: t.appNav.renameChat,
              name: t.appNav.chatName,
              deleteTitle: t.appNav.deleteChatTitle,
              deleteBody: t.appNav.deleteChatBody,
              cancel: t.appNav.cancel,
              togglePinned: t.appNav.togglePinned,
            }}
            onNavigate={onNavigate}
          />
        </div>
      )}

      {user && (
        <div className="mt-4 border-t border-line pt-4">
          <PlanCard collapsed={collapsed} onNavigate={onNavigate} />
          <button
            type="button"
            onClick={() => logout("/")}
            title={tip(t.appNav.logout)}
            className={`mt-2 flex h-10 w-full items-center gap-3 rounded-lg ${collapsed ? "justify-center" : "px-3"} text-sm text-muted transition-colors hover:bg-highlight/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover`}
          >
            <LogoutIcon className="size-[18px] shrink-0 rtl:-scale-x-100" />
            <span className={labelClass}>{t.appNav.logout}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Sidebar foot: the Upgrade button for people who choose their own plan (/plan, or /checkout while a
 * paid plan waits for payment). A university member's plan comes from the university: no button. */
function PlanCard({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { user } = useAuth();
  const { locale } = useLocale();
  const usage = user?.plan_usage;
  if (!user || !usage || usage.tier === "staff") return null;
  const own = choosesOwnPlan(user);
  const c = CHECKOUT_TEXT[locale];
  const sub = user.subscription;
  const tier = usage.tier;
  // A paid plan that still waits for payment goes to checkout; otherwise to the plans page.
  const href = sub?.awaiting_payment ? "/checkout" : "/plan";
  const action = sub?.awaiting_payment ? c.banner.action : tier === "scale" ? c.changePlan : c.upgrade;
  if (!own) return null;
  if (collapsed)
    return (
      <Link href={href} onClick={onNavigate} title={action}
        className="mx-auto grid size-10 place-items-center rounded-lg bg-highlight text-accent transition-colors hover:bg-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover">
        <SparkIcon className="size-[18px]" />
        <span className="sr-only">{action}</span>
      </Link>
    );
  return (
      <Link href={href} onClick={onNavigate}
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover">
        <SparkIcon className="size-4" />
        {action}
      </Link>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t, locale } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [preferred, setCollapsed] = useState(readCollapsed);
  const inStudio = pathname === "/scripts";
  const [studioExpanded, expandStudio] = useState(false);
  if (!inStudio && studioExpanded) expandStudio(false);
  const collapsed = inStudio ? !studioExpanded : preferred;

  function toggleSidebar() {
    if (inStudio) {
      expandStudio(!studioExpanded);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Not remembered, but it still works for this visit.
    }
  }

  useEffect(() => {
    // replace(): the signed-in page leaves the history, so Back cannot bring it back.
    if (!loading && !user) router.replace(takeLogoutTarget() ?? "/login");
    // First-time accounts finish /onboarding first (the API also refuses them: 403 onboarding_required).
    else if (user && user.onboarding_completed === false) router.replace("/onboarding");
  }, [loading, user, router]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  if (loading || !user || user.onboarding_completed === false) {
    return <div className="grid min-h-screen place-items-center text-sm text-muted">{t.common.loading}</div>;
  }

  return (
    <div className="min-h-screen bg-white lg:flex">
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 overflow-hidden border-e border-line bg-page px-3 py-4 transition-[width] duration-200 motion-reduce:transition-none lg:block print:hidden ${
          collapsed ? "w-16" : "w-56"
        }`}
      >
        <SidebarContent collapsed={collapsed} onToggle={toggleSidebar} />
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
            className="absolute inset-y-0 start-0 w-72 max-w-[85vw] bg-page px-4 py-6 shadow-lift"
          >
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-2 sm:gap-3 border-b border-transparent bg-white/90 px-4 py-3 backdrop-blur sm:px-8 print:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="app-drawer"
            aria-label={t.common.openMenu}
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-white transition-colors hover:bg-soft lg:hidden"
          >
            <MenuIcon />
          </button>
          <div className="max-[359px]:hidden lg:hidden">
            <Logo href={user.role === "super_admin" ? "/admin" : "/dashboard"} />
          </div>
          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            {choosesOwnPlan(user) && (user.plan_usage?.tier ?? "free") === "free" && !pathname.startsWith("/plan") && !pathname.startsWith("/checkout") && (
              <Link
                href="/pricing"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
              >
                <SparkIcon className="size-4" />
                {CHECKOUT_TEXT[locale].upgrade}
              </Link>
            )}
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

