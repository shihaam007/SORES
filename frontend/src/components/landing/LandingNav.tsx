"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, CloseIcon, MenuIcon } from "@/components/icons";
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
    <header className="sticky top-0 z-40 border-b border-line/80 bg-page/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-4 py-4 sm:px-6">
        <Logo />

        <nav aria-label="Main" className="ms-6 hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-soft hover:text-primary">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-2">
          <LanguageSwitcher />
          {/* Wrapped so "hidden" isn't overridden by the button's own inline-flex. */}
          <div className="hidden items-center gap-2 sm:flex">
            <Link href="/login" className={buttonClass("secondary")}>
              {t.landingNav.signIn}
            </Link>
            <Link href="/register" className={buttonClass("primary", "md", "group")}>
              {t.landingNav.signUp}
              <ArrowRightIcon className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={open ? t.common.closeMenu : t.common.openMenu}
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-white text-primary transition-colors hover:bg-soft lg:hidden"
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {open && (
        <div id="landing-menu" className="border-t border-line bg-page lg:hidden">
          <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-col px-4 py-3 sm:px-6">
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
              <Link href="/register" className={buttonClass("primary", "md", "group")}>
                {t.landingNav.signUp}
                <ArrowRightIcon className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
