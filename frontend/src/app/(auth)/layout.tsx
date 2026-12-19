"use client";

import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useLocale } from "@/lib/locale";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo dark />
        <div className="pointer-events-none absolute -end-24 top-16 size-96 rounded-full bg-iris" />
        <div className="pointer-events-none absolute end-48 top-72 size-44 rounded-full bg-teal" />
        <div className="pointer-events-none absolute end-24 top-[26rem] size-16 rounded-full bg-gold" />
        <div className="relative max-w-md">
          <h2 className="font-display text-3xl font-bold leading-tight">{t.authAside.flow}</h2>
          <p className="mt-3 text-white/70">{t.authAside.tagline}</p>
        </div>
      </aside>
      <main className="flex flex-col p-6">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  );
}
