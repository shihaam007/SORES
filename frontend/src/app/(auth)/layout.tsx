"use client";

import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";

/** Sign in / sign up: one centred column, logo on top and the form card below it. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="flex justify-end px-4 pt-4 sm:px-6">
        <LanguageSwitcher />
      </header>
      <main className="flex flex-1 flex-col items-center px-4 pt-4 pb-10 sm:justify-center sm:pt-2">
        <Logo size="lg" />
        <div
          className="mt-6 w-full max-w-[440px] rounded-2xl border border-line bg-white p-5 shadow-lift sm:mt-8 sm:p-8"
        >
          {children}
        </div>
      </main>
    </div>
  );
}
