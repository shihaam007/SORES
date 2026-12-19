"use client";

import Link from "next/link";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useLocale } from "@/lib/locale";

export default function Home() {
  const { t } = useLocale();

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5">
        <Logo />
        <nav className="flex flex-wrap items-center gap-2 text-sm">
          <LanguageSwitcher />
          <Link href="/login" className="rounded-xl px-4 py-2 text-ink hover:bg-iris-light">
            {t.home.login}
          </Link>
          <Link href="/register" className="rounded-xl bg-iris px-4 py-2 font-medium text-white hover:bg-iris-dark">
            {t.home.startFree}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-6 pb-24 pt-20 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-iris">{t.home.eyebrow}</p>
        <h1 className="mt-4 font-display text-4xl font-bold leading-tight text-navy sm:text-5xl">{t.home.title}</h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted">{t.home.body}</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/register" className="rounded-xl bg-iris px-6 py-3 font-medium text-white hover:bg-iris-dark">
            {t.home.createAccount}
          </Link>
          <Link href="/login" className="rounded-xl border border-line bg-white px-6 py-3 font-medium text-navy">
            {t.home.loginToAccount}
          </Link>
        </div>
      </main>
    </div>
  );
}
