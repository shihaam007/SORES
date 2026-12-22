"use client";

import Link from "next/link";
import { FormSection } from "@/components/landing/FormSection";
import { Hero } from "@/components/landing/Hero";
import { ArrowRightIcon, PlusIcon } from "@/components/icons";
import { Features } from "@/components/landing/Features";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";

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
        <Hero />

        <FormSection />

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-[1200px] scroll-mt-20 px-4 pb-20 sm:px-6 sm:pb-24">
          <SectionHeading title={t.howItWorks.title} subtitle={t.howItWorks.subtitle} />
          <HowItWorks />
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-y border-line-soft bg-white">
          <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 sm:py-24">
            <SectionHeading title={t.features.title} subtitle={t.features.subtitle} />
            <Features />
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 bg-soft">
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
