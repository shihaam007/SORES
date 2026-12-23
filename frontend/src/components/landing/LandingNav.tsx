"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRightIcon, CloseIcon, MenuIcon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

export function LandingNav() {
  // Signed in: the account and a way back into the app instead of "Sign in / Sign up".
  const { user, loading } = useAuth();
  const appHome = !user ? "/login" : user.onboarding_completed === false ? "/onboarding" : user.role === "super_admin" ? "/admin" : "/dashboard";
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Section links jump within the home page; from other pages (e.g. /pricing) they go home first.
  const pathname = usePathname();
  const home = pathname === "/";
  const section = (id: string) => (home ? `#${id}` : `/#${id}`);
  const links = [
    { href: section("how-it-works"), label: t.landingNav.howItWorks },
    { href: section("features"), label: t.landingNav.features },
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
    <header className="sticky top-0 z-40 h-20 px-2 pt-3 sm:px-4">
      <div className={`mx-auto max-w-[1200px] rounded-[28px] border border-line bg-white/90 backdrop-blur-md transition-shadow duration-300 ${
          scrolled ? "shadow-[0_10px_34px_rgb(26_73_224/0.2)]" : "shadow-[0_8px_30px_rgb(26_73_224/0.12)]"
        }`}>
        <div className="flex h-16 items-center gap-2 ps-4 pe-2.5 sm:gap-4 sm:ps-6 sm:pe-3 xl:grid xl:grid-cols-[1fr_auto_1fr]">
          <Logo />

          <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                aria-current={active === l.href ? "true" : undefined}
                className={`whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium transition-colors hover:bg-highlight/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                  active === l.href ? "bg-highlight/60 text-accent" : "text-primary"
                }`}
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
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
              <Link href="/register" className={buttonClass("primary", "md", "group whitespace-nowrap rounded-full!")}>
                {t.landingNav.signUp}
                <ArrowRightIcon className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
              </Link>
            </div>
            )}
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="landing-menu"
              aria-label={open ? t.common.closeMenu : t.common.openMenu}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-white text-primary transition-colors hover:bg-soft xl:hidden"
            >
              {open ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>

        {open && (
          <div id="landing-menu" className="border-t border-line xl:hidden">
            <nav aria-label="Main" className="flex flex-col px-3 py-3">
              {links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-3 text-primary transition-colors hover:bg-soft"
                >
                  {l.label}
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
