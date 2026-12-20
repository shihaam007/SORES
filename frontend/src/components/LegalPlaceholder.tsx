"use client";

import Link from "next/link";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";

/** Terms / Privacy pages until the real texts are written. */
export function LegalPlaceholder({ kind }: { kind: "terms" | "privacy" }) {
  const { t } = useLocale();
  const title = kind === "terms" ? t.legalPages.termsTitle : t.legalPages.privacyTitle;

  return (
    <div className="min-h-screen bg-page">
      <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Logo />
        <LanguageSwitcher />
      </header>
      <main className="mx-auto max-w-2xl px-4 py-20 sm:px-6">
        <h1 className="font-display text-[40px] leading-[1.1] sm:text-[54px]">{title}</h1>
        <p className="mt-6 text-lg text-muted">{t.legalPages.body}</p>
        <Link href="/" className={buttonClass("secondary", "md", "mt-10")}>
          {t.legalPages.back}
        </Link>
      </main>
    </div>
  );
}
