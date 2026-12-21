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
    { href: "#how-it-works", label: t.landingNav.howItWorks },
    { href: "#use-cases", label: t.landingNav.useCases },
    { href: "#impact", label: t.landingNav.impact },
    { href: "#faq", label: t.landingNav.faq },
    { href: "#contact", label: t.landingNav.contact },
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
  const [active, setActive] = useState("");
  useEffect(() => {
    const ids = ["how-it-works", "use-cases", "principles", "impact", "faq", "contact"];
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
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur transition-[background-color,box-shadow,border-color] duration-300 ${
        scrolled ? "border-line bg-page/95 shadow-[0_6px_24px_-12px_rgb(33_39_33/0.25)]" : "border-line/60 bg-page/80"
      }`}
    >
      <div
        className={`mx-auto flex max-w-[1200px] items-center gap-4 px-4 transition-[padding] duration-300 sm:px-6 ${
          scrolled ? "py-2.5" : "py-4"
        }`}
      >
        <Logo />

        <nav aria-label="Main" className="ms-6 hidden items-center gap-1 xl:flex">
          {links.map((l) => {
            const current = active === l.href;
            return (
              <a
                key={l.href}
                href={l.href}
                aria-current={current ? "true" : undefined}
                className={`relative rounded-lg px-3 py-2 text-sm transition-colors hover:bg-soft hover:text-primary ${
                  current ? "font-medium text-primary" : "text-muted"
                }`}
              >
                {l.label}
                <span
                  aria-hidden
                  className={`absolute inset-x-3 -bottom-px h-0.5 origin-center rounded-full bg-accent transition-transform duration-300 ${
                    current ? "scale-x-100" : "scale-x-0"
                  }`}
                />
              </a>
            );
          })}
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
            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-white text-primary transition-colors hover:bg-soft xl:hidden"
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {open && (
        <div id="landing-menu" className="border-t border-line bg-page xl:hidden">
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
