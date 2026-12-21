"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";

export function LandingNav() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = [
    { href: "#use-cases", label: t.landingNav.useCases },
    { href: "#principles", label: t.landingNav.principles },
    { href: "#impact", label: t.landingNav.impact },
    { href: "#contact", label: t.landingNav.contact },
  ];

  return (
    <header className="sticky top-0 z-40 h-20 px-2 pt-3 sm:px-4">
      <div className="mx-auto max-w-[1200px] rounded-[28px] border border-line bg-white/90 shadow-[0_8px_30px_rgb(26_73_224/0.12)] backdrop-blur-md">
        <div className="flex h-16 items-center gap-2 ps-4 pe-2.5 sm:gap-4 sm:ps-6 sm:pe-3 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Logo />

          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
            {links.map((l) => (
              <a key={l.href} href={l.href} className="rounded-full px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-highlight/60 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover">
                {l.label}
              </a>
            ))}
          </nav>

          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
            {/* Wrapped so "hidden" isn't overridden by the button's own inline-flex. */}
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login" className={buttonClass("ghost", "md", "rounded-full!")}>
                {t.landingNav.signIn}
              </Link>
              <Link href="/register" className={buttonClass("primary", "md", "rounded-full!")}>
                {t.landingNav.signUp}
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="landing-menu"
              aria-label={open ? t.common.closeMenu : t.common.openMenu}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-white text-primary transition-colors hover:bg-soft lg:hidden"
            >
              {open ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>

        {open && (
          <div id="landing-menu" className="border-t border-line lg:hidden">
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
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:hidden">
                <Link href="/login" className={buttonClass("secondary")}>
                  {t.landingNav.signIn}
                </Link>
                <Link href="/register" className={buttonClass("primary")}>
                  {t.landingNav.signUp}
                </Link>
              </div>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
