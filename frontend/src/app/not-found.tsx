"use client";

import Link from "next/link";
import { ArrowRightIcon, SearchIcon } from "@/components/icons";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

/** Shown for any URL that doesn't exist, in the visitor's language. */
export default function NotFound() {
  const { t } = useLocale();
  const { user } = useAuth();
  const n = t.notFound;

  const quickLinks = [
    { href: "/#how-it-works", label: t.landingNav.howItWorks },
    { href: "/#faq", label: t.landingNav.faq },
    { href: "/#contact", label: t.landingNav.contact },
  ];

  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-hidden">
      {/* Soft brand glow and dot grid behind the content */}
      <div aria-hidden className="absolute top-1/3 left-1/2 -z-10 size-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/15 blur-3xl" />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 opacity-[0.35] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)] [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:24px_24px]"
      />

      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <div className="max-w-xl text-center">
          <p
            aria-hidden
            dir="ltr"
            className="flex items-center justify-center gap-2 font-display text-[96px] leading-none font-extrabold tracking-tighter text-accent-strong sm:gap-3 sm:text-[140px]"
          >
            <span>4</span>
            <span className="grid size-[84px] place-items-center rounded-full border-[10px] border-accent-strong sm:size-[120px] sm:border-[14px]">
              <SearchIcon className="size-8 text-primary sm:size-11" />
            </span>
            <span>4</span>
          </p>

          <h1 className="mt-8 font-display text-3xl leading-tight sm:text-4xl">{n.title}</h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">{n.body}</p>

          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/" className={buttonClass("primary", "lg", "group")}>
              <ArrowRightIcon className="size-5 rotate-180 transition-transform duration-150 group-hover:-translate-x-1 rtl:rotate-0 rtl:group-hover:translate-x-1" />
              {n.home}
            </Link>
            {user ? (
              <Link href="/dashboard" className={buttonClass("secondary", "lg")}>
                {n.dashboard}
              </Link>
            ) : (
              <Link href="/login" className={buttonClass("secondary", "lg")}>
                {t.landingNav.signIn}
              </Link>
            )}
          </div>

          <div className="mt-12 border-t border-line pt-6">
            <p className="text-sm text-muted">{n.help}</p>
            <ul className="mt-3 flex flex-wrap justify-center gap-2">
              {quickLinks.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-block rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-primary transition-colors hover:border-primary/30 hover:bg-highlight"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </main>

      <footer className="px-4 py-6 text-center text-sm text-muted">{t.footer.rights(new Date().getFullYear())}</footer>
    </div>
  );
}
