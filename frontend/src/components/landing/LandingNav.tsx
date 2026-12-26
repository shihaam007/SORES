"use client";

import { useAuth } from "@/lib/auth";
import { AccountMenu } from "@/components/auth/AccountMenu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRightIcon, CloseIcon, MenuIcon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Solutions } from "./Solutions";
import { ResearchMenu } from "./ResearchMenu";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { LIBRARY_TEXT } from "@/lib/library-text";
import { useLocale } from "@/lib/locale";

export function LandingNav() {
  const { user, loading } = useAuth();
  const appHome = !user ? "/login" : user.onboarding_completed === false ? "/onboarding" : user.role === "super_admin" ? "/admin" : "/dashboard";
  const { t, locale } = useLocale();
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    function dismiss(e: Event) {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  // Section links jump within the home page; from other pages (e.g. /pricing) they go home first.
  const pathname = usePathname();
  const home = pathname === "/";
  const section = (id: string) => (home ? `#${id}` : `/#${id}`);
  const links = [
    { href: section("how-it-works"), label: t.landingNav.howItWorks },
    { href: section("features"), label: t.landingNav.features },
    { href: "/library", label: LIBRARY_TEXT[locale].nav },
    { href: "/pricing", label: t.landingNav.pricing },
    { href: section("faq"), label: t.landingNav.faq },
    { href: section("contact"), label: t.landingNav.contact },
  ];

  // Compact header with a shadow once the page is scrolled.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlight the link of the section in the middle of the screen.
  const [visible, setActive] = useState("");
  const active = home ? visible : pathname;
  useEffect(() => {
    const ids = ["how-it-works", "features", "faq", "contact"];
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = `#${e.target.id}`;
          setActive((prev) => (e.isIntersecting ? id : prev === id ? "" : prev));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  return (
    <header ref={header} className="pointer-events-none sticky top-0 z-40 h-20 px-2 pt-2 sm:px-5 sm:pt-3">
      <div style={{ pointerEvents: "auto" }} className={`relative mx-auto max-w-[1280px] rounded-[22px] border backdrop-blur-xl transition-[background-color,box-shadow,border-color,transform] duration-300 motion-reduce:transition-none ${
        scrolled || open
          ? "-translate-y-1 border-line/80 bg-white/95 shadow-[0_10px_32px_#102d751a]"
          : "border-white bg-white/85 shadow-[0_6px_28px_#164ec412,0_0_0_1px_#194de010]"
      }`}>
        <div className={`mx-auto flex max-w-[1280px] items-center justify-between gap-2 px-3 transition-[height] duration-300 motion-reduce:transition-none sm:ps-6 sm:pe-4 ${scrolled ? "h-14 sm:h-15" : "h-15 sm:h-17"}`}>
          <Logo />

          <nav aria-label="Main" className="hidden items-center gap-4 min-[1220px]:flex xl:gap-5">
            <Solutions />
            {home && <ResearchMenu />}
            {(home ? links.slice(1) : links).map((l) => (
              <a
                key={l.href}
                href={l.href}
                aria-current={active === l.href ? "true" : undefined}
                className={`relative whitespace-nowrap py-3 text-sm font-medium transition-colors after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-accent after:transition-transform hover:text-accent hover:after:scale-x-100 motion-reduce:after:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                  active === l.href ? "text-accent after:scale-x-100" : "text-primary"
                }`}
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <div onFocus={() => setOpen(false)} className="[&>div>button]:border-transparent [&>div>button]:bg-transparent [&>div>button:hover]:bg-page">
              <LanguageSwitcher compact />
            </div>
            <span aria-hidden className="hidden h-5 w-px bg-line sm:block" />
            {user ? (
              <div className="flex items-center gap-2">
                {/* Wrapped so "hidden" isn't overridden by the button's own inline-flex. */}
                <div className="hidden lg:block">
                  <Link href={appHome} className={buttonClass("primary", "md", "whitespace-nowrap rounded-full!")}>
                    {t.notFound.dashboard}
                  </Link>
                </div>
                <AccountMenu />
              </div>
            ) : loading ? (
              // Still checking the session: show neither, so a signed-in visitor never sees "Sign in" flash.
              <span aria-hidden className="hidden h-10 w-40 sm:block" />
            ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login" className={buttonClass("ghost", "md", "whitespace-nowrap rounded-full!")}>
                {t.landingNav.signIn}
              </Link>
              <Link href="/register" className={buttonClass("primary", "md", "group whitespace-nowrap rounded-xl! bg-linear-to-br from-[#376aff] to-[#1039cf] shadow-[0_5px_14px_#1a49e038] hover:brightness-110")}>
                {t.landingNav.signUp}
                <ArrowRightIcon className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
              </Link>
            </div>
            )}
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              ref={toggle}
              aria-expanded={open}
              aria-controls="landing-menu"
              aria-label={open ? t.common.closeMenu : t.common.openMenu}
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-page text-accent transition-colors hover:bg-soft min-[1220px]:hidden"
            >
              {open ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>

        {open && (
          <div id="landing-menu" className="step-enter max-h-[calc(100dvh-80px)] overflow-y-auto border-t border-line min-[1220px]:hidden">
            <nav aria-label="Main" className="mx-auto flex max-w-3xl flex-col gap-1 px-4 py-4">
              <Solutions />
              {home && <ResearchMenu closeMobile={() => setOpen(false)} />}
              {(home ? links.slice(1) : links).map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  aria-current={active === l.href ? "true" : undefined}
                  className="flex items-center justify-between rounded-xl px-4 py-3 font-medium text-primary transition-colors hover:bg-page aria-current:bg-page aria-current:text-accent"
                >
                  {l.label}
                  <ArrowRightIcon className="size-4 text-accent rtl:rotate-180" />
                </a>
              ))}
              {user ? (
                <div className="mt-3 border-t border-line pt-4 sm:hidden">
                  <Link href={appHome} className={buttonClass("primary", "md", "w-full")}>
                    {t.notFound.dashboard}
                  </Link>
                </div>
              ) : loading ? null : (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:hidden">
                  <Link href="/login" className={buttonClass("secondary")}>
                    {t.landingNav.signIn}
                  </Link>
                  <Link href="/register" className={buttonClass("primary")}>
                    {t.landingNav.signUp}
                  </Link>
                </div>
              )}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
