"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { LandingNav } from "@/components/landing/LandingNav";
import { UseCaseTabs } from "@/components/landing/UseCaseTabs";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { CONTACT_EMAIL, RESEARCHER_COUNT } from "@/lib/site";

const NUMERALS = ["01", "02", "03"];

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 className="font-display text-[28px] leading-[1.1] sm:text-[36px]">{title}</h2>
      {subtitle && <p className="mt-3 text-muted">{subtitle}</p>}
    </div>
  );
}

export default function Home() {
  const { t } = useLocale();

  return (
    <div className="min-h-screen">
      <LandingNav />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-[1200px] px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24 sm:pb-28">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-white py-1 ps-1 pe-3 text-sm shadow-soft">
            <span className="rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold">{t.hero.badgeNew}</span>
            <span className="text-muted">{t.hero.badgeText}</span>
          </p>
          <h1 className="mx-auto mt-6 max-w-4xl font-display text-[40px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[60px]">
            {t.hero.titleLine1}
            <br />
            <span className="text-accent-strong">{t.hero.titleLine2}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted">{t.hero.subtitle}</p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link href="/register" className={buttonClass("primary", "lg", "group")}>
              {t.hero.signUp}
              <ArrowRightIcon className="size-5 transition-transform duration-150 group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
            </Link>
            <a href="#contact" className={buttonClass("secondary", "lg")}>
              {t.hero.contact}
            </a>
          </div>
          <p className="mt-10 text-sm text-muted">{t.hero.trusted(RESEARCHER_COUNT)}</p>
        </section>

        {/* Use cases by field */}
        <section id="use-cases" className="scroll-mt-20 border-y border-line-soft bg-soft">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
            <SectionHeading title={t.useCases.title} subtitle={t.useCases.subtitle} />
            <div className="mt-10">
              <UseCaseTabs />
            </div>
          </div>
        </section>

        {/* Three principles */}
        <section id="principles" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 sm:px-6 sm:py-24">
          <SectionHeading title={t.principles.title} subtitle={t.principles.subtitle} />
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {t.principles.items.map((item, i) => (
              <li key={item.name} className="border-t-2 border-primary pt-6">
                <span aria-hidden className="font-display text-5xl leading-none font-extrabold text-accent-strong">
                  {NUMERALS[i]}
                </span>
                <h3 className="mt-3 font-display text-2xl leading-tight">{item.name}</h3>
                <p className="mt-3 leading-relaxed text-muted">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Stats */}
        <section id="impact" className="scroll-mt-20 bg-ink text-white">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
            <h2 className="font-display text-[28px] leading-[1.1] sm:text-[36px]">{t.impact.title}</h2>
            <dl className="mt-12 grid gap-10 sm:grid-cols-3">
              {t.impact.stats.map((s) => (
                <div key={s.label} className="border-t border-white/15 pt-6">
                  <dt className="sr-only">{s.label}</dt>
                  <dd className="font-display text-6xl leading-none font-extrabold text-accent" dir="ltr">
                    {s.value}
                  </dd>
                  <dd className="mt-3 text-white/75">{s.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Testimonial (placeholder: replace with a real quote and permission) */}
        <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 sm:py-28">
          <figure className="mx-auto max-w-3xl text-center">
            <blockquote className="font-display text-[26px] leading-snug font-semibold sm:text-[32px] sm:leading-[1.25]">
              “{t.testimonial.quote}”
            </blockquote>
            <figcaption className="mt-6 text-sm text-muted">— {t.testimonial.attribution}</figcaption>
          </figure>
        </section>
      </main>

      {/* Footer */}
      <footer id="contact" className="scroll-mt-20 border-t border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-2">
          <div>
            <Logo />
            <p className="mt-4 max-w-sm text-sm text-muted">{t.footer.tagline}</p>
          </div>
          <div>
            <h2 className="font-display text-2xl">{t.footer.contactTitle}</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{t.footer.contactBody}</p>
            {CONTACT_EMAIL ? (
              <a href={`mailto:${CONTACT_EMAIL}`} className={buttonClass("secondary", "md", "mt-4")} dir="ltr">
                {CONTACT_EMAIL}
              </a>
            ) : (
              <Link href="/register" className={buttonClass("primary", "md", "group mt-4")}>
                {t.hero.signUp}
                <ArrowRightIcon className="size-4 transition-transform duration-150 group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
              </Link>
            )}
          </div>
        </div>
        <div className="border-t border-line-soft">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted sm:px-6">
            <p>{t.footer.rights(new Date().getFullYear())}</p>
            <nav className="flex gap-5">
              <Link href="/terms" className="hover:text-primary">
                {t.footer.terms}
              </Link>
              <Link href="/privacy" className="hover:text-primary">
                {t.footer.privacy}
              </Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
