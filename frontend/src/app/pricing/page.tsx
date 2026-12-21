"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { PricingTable } from "@/components/pricing/PricingTable";
import { ErrorNote, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { useAuth } from "@/lib/auth";
import { billingApi, choosesOwnPlan, recommendedPlan, type PublicPricing } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { PRICING_TEXT } from "@/lib/pricing-text";

type Audience = "individual" | "institution";

/** Public pricing: every active plan from the Super Admin, for individuals and for universities. */
export default function PricingPage() {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const { user } = useAuth();
  const [data, setData] = useState<PublicPricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>("individual");
  const [period, setPeriod] = useState<Interval>("year");

  useEffect(() => {
    const id = setTimeout(() => {
      // /pricing?for=universities opens the university plans.
      if (new URLSearchParams(window.location.search).get("for") === "universities") setAudience("institution");
      billingApi
        .pricing()
        .then(setData)
        .catch(() => setError(p.loadError));
    }, 0);
    return () => clearTimeout(id);
  }, [p.loadError]);

  const plans = data ? data[audience] : [];
  const recommended = audience === "individual" && data ? recommendedPlan(data.individual, "researcher") : null;
  // Signed-in students and researchers change their plan inside the app.
  const inApp = audience === "individual" && choosesOwnPlan(user);

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <PricingTable
          heading="h1"
          plans={plans}
          period={period}
          onPeriod={setPeriod}
          recommended={recommended}
          controls={
            <label className="relative inline-flex items-center">
              <span className="sr-only">{p.audience}</span>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as Audience)}
                className="appearance-none rounded-full border border-line bg-white py-2.5 ps-4 pe-10 text-sm font-semibold text-primary shadow-soft outline-none transition-colors hover:border-primary/30 focus-visible:ring-2 focus-visible:ring-primary-hover"
              >
                <option value="individual">{p.audiences.individual}</option>
                <option value="institution">{p.audiences.institution}</option>
              </select>
              <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute end-3.5 size-4 text-muted">
                <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
              </svg>
            </label>
          }
          before={
            <>
              <div className="mt-4">
                <ErrorNote message={error} />
              </div>
              {!data && !error && <p className="mt-16 text-center text-muted">…</p>}
              {data && plans.length === 0 && <p className="mt-12 text-center text-muted">{p.noPlans}</p>}
            </>
          }
          cta={(plan, { payable, recommended: rec }) => {
            const style = buttonClass(rec ? "primary" : "outline", "lg", "w-full");
            if (plan.custom || (!plan.is_free && !payable && !Number(plan.monthly_price)))
              return (
                <Link href="/#contact" className={style}>
                  {p.cta.contact}
                </Link>
              );
            const usePeriod = payable ? period : "month";
            if (audience === "institution")
              return (
                <Link
                  href={`/register?type=institution&plan=${encodeURIComponent(plan.slug)}&period=${usePeriod}`}
                  className={buttonClass("primary", "lg", "w-full")}
                >
                  {plan.trial_enabled ? p.cta.trial(plan.trial_days) : p.cta.register}
                </Link>
              );
            if (inApp)
              return (
                <Link href="/plan" className={style}>
                  {user?.subscription?.plan.slug === plan.slug ? p.cta.current : plan.is_free ? p.cta.start : p.cta.choose(plan.name)}
                </Link>
              );
            return (
              <Link href={plan.is_free ? "/register" : `/register?period=${usePeriod}`} className={style}>
                {plan.is_free ? p.cta.start : p.cta.choose(plan.name)}
              </Link>
            );
          }}
        />

        <div className="mt-10 flex flex-col items-center gap-2 text-center text-sm text-muted">
          <p className="max-w-2xl">{p.payNote}</p>
          <p>
            {p.questions}{" "}
            <Link href="/#contact" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
              {p.contact}
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
