"use client";

import { usePathname } from "next/navigation";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Logo } from "@/components/Logo";
import { useLocale } from "@/lib/locale";

function CheckIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 10.5 3.2 3L15 7" />
    </svg>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLocale();
  const p = t.authPanel;
  // Sign-up onboarding needs room for its cards and plans: full width, no brand panel.
  const wide = usePathname() === "/register";

  return (
    <div className="flex min-h-screen bg-page">
      {/* Form side */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-5">
          <Logo />
          <LanguageSwitcher />
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-16 sm:items-center sm:px-8 sm:pt-0">
          <div
            className={`w-full rounded-2xl border border-line bg-white p-6 shadow-lift sm:p-10 ${wide ? "max-w-[960px]" : "max-w-[440px]"}`}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Brand side (large screens) */}
      <aside className={`relative ${wide ? "hidden" : "hidden lg:flex"} w-[44%] max-w-[640px] shrink-0 overflow-hidden bg-ink text-white lg:flex-col lg:justify-between lg:p-12 xl:p-16`}>
        <div aria-hidden className="pointer-events-none absolute -top-32 -end-32 size-[420px] rounded-full bg-accent/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -start-24 size-[360px] rounded-full bg-accent/10 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]"
        />

        <div className="relative">
          <Logo tone="light" />
        </div>

        <div className="relative">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-semibold tracking-wide text-accent rtl:tracking-normal">
            <span className="size-1.5 rounded-full bg-accent" />
            {p.eyebrow}
          </p>
          <h2 className="mt-6 max-w-md font-display text-[34px] leading-[1.12] font-extrabold xl:text-[40px]">{p.title}</h2>
          <ul className="mt-10 space-y-4">
            {p.points.map((point) => (
              <li key={point} className="flex items-start gap-3 text-white/80">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
                  <CheckIcon />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative border-t border-white/10 pt-6 text-sm text-white/55">{p.footer}</p>
      </aside>
    </div>
  );
}
