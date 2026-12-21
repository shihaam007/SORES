"use client";

import Link from "next/link";
import { ArrowRightIcon, PlusIcon } from "@/components/icons";
import { CountUp } from "@/components/landing/CountUp";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { UseCaseTabs } from "@/components/landing/UseCaseTabs";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { RESEARCHER_COUNT } from "@/lib/site";

const NUMERALS = ["01", "02", "03"];

function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="reveal max-w-2xl">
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

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 pb-20 sm:px-6 sm:pb-24">
          <SectionHeading title={t.howItWorks.title} subtitle={t.howItWorks.subtitle} />
          <HowItWorks />
        </section>

        {/* Use cases by field */}
        <section id="use-cases" className="scroll-mt-20 border-y border-line-soft bg-soft">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
            <SectionHeading title={t.useCases.title} subtitle={t.useCases.subtitle} />
            <div className="reveal mt-10">
              <UseCaseTabs />
            </div>
          </div>
        </section>

        {/* Three principles */}
        <section id="principles" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-20 sm:px-6 sm:py-24">
          <SectionHeading title={t.principles.title} subtitle={t.principles.subtitle} />
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
            {t.principles.items.map((item, i) => (
              <li key={item.name} className="reveal group border-t-2 border-primary pt-6 transition-colors duration-300 hover:border-accent">
                <span aria-hidden className="inline-block font-display text-5xl leading-none font-extrabold text-accent-strong transition-transform duration-300 group-hover:-translate-y-1">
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
            <h2 className="reveal font-display text-[28px] leading-[1.1] sm:text-[36px]">{t.impact.title}</h2>
            <dl className="mt-12 grid gap-10 sm:grid-cols-3">
              {t.impact.stats.map((s) => (
                <div key={s.label} className="reveal border-t border-white/15 pt-6">
                  <dt className="sr-only">{s.label}</dt>
                  <dd className="font-display text-6xl leading-none font-extrabold text-accent" dir="ltr">
                    <CountUp value={s.value} />
                  </dd>
                  <dd className="mt-3 text-white/75">{s.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Testimonial (placeholder: replace with a real quote and permission) */}
        <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 sm:py-28">
          <figure className="reveal mx-auto max-w-3xl text-center">
            <blockquote className="font-display text-[26px] leading-snug font-semibold sm:text-[32px] sm:leading-[1.25]">
              “{t.testimonial.quote}”
            </blockquote>
            <figcaption className="mt-6 text-sm text-muted">— {t.testimonial.attribution}</figcaption>
          </figure>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line-soft bg-soft">
          <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
            <div className="reveal">
              <h2 className="font-display text-[28px] leading-[1.1] sm:text-[36px]">{t.faq.title}</h2>
              <p className="mt-3 text-muted">
                {t.faq.subtitle}{" "}
                <a href="#contact" className="font-medium text-primary-hover underline-offset-4 hover:underline">
                  {t.footer.contactTitle}
                </a>
              </p>
            </div>
            <div className="space-y-3">
              {t.faq.items.map((item, i) => (
                <details
                  key={item.q}
                  name="faq"
                  open={i === 0}
                  className="reveal group rounded-xl border border-line bg-white shadow-soft transition-[border-color,box-shadow] duration-200 hover:border-primary/25 open:border-primary/25 open:shadow-lift"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-4 font-medium text-primary [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-soft text-primary transition duration-300 group-open:rotate-45 group-open:bg-accent group-open:text-on-accent">
                      <PlusIcon className="size-4" />
                    </span>
                  </summary>
                  <p className="px-5 pb-5 leading-relaxed text-muted">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
          <div className="reveal relative isolate overflow-hidden rounded-3xl bg-ink px-6 py-14 text-center text-white sm:px-12 sm:py-20">
            <div aria-hidden className="absolute -top-24 left-1/2 -z-10 size-[28rem] -translate-x-1/2 rounded-full bg-accent/25 blur-3xl" />
            <div
              aria-hidden
              className="absolute inset-0 -z-10 opacity-[0.07] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]"
            />
            <h2 className="mx-auto max-w-2xl font-display text-[30px] leading-[1.1] sm:text-[42px]">{t.cta.title}</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-white/75">{t.cta.body}</p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link href="/register" className={buttonClass("primary", "lg", "group")}>
                {t.hero.signUp}
                <ArrowRightIcon className="size-5 transition-transform duration-150 group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-white/25 px-6 py-3 text-base font-medium text-white transition-colors hover:border-white/50 hover:bg-white/10"
              >
                {t.landingNav.signIn}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
