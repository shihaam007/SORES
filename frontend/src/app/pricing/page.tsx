"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { NoPlans, PricingTable, SegmentSelect, type Segment } from "@/components/pricing/PricingTable";
import { ErrorNote, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { useAuth } from "@/lib/auth";
import { billingApi, choosesOwnPlan, recommendedPlan, type PublicPricing } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { PRICING_TEXT } from "@/lib/pricing-text";

/** Sign-up link: Industry opens an Industry account; a paid plan carries its slug and billing period. */
function signupHref(segment: Segment, plan: string | null, period: Interval) {
  const q = new URLSearchParams();
  if (segment === "industry") q.set("type", "industry");
  if (plan) {
    q.set("plan", plan);
    q.set("period", period);
  }
  const query = q.toString();
  return query ? `/register?${query}` : "/register";
}

/** Public pricing: every active plan from the Super Admin, for individuals and for universities. */
export default function PricingPage() {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const { user } = useAuth();
  const [data, setData] = useState<PublicPricing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<Segment>("academic");
  const [period, setPeriod] = useState<Interval>("year");

  useEffect(() => {
    const id = setTimeout(() => {
      // /pricing?for=industry opens the industry plans.
      if (new URLSearchParams(window.location.search).get("for") === "industry") setSegment("industry");
      billingApi
        .pricing()
        .then(setData)
        .catch(() => setError(p.loadError));
    }, 0);
    return () => clearTimeout(id);
  }, [p.loadError]);

  const plans = data ? data[segment] : [];
  const recommended = data ? recommendedPlan(plans.filter((pl) => pl.audience === "individual"), "researcher") : null;
  // Signed-in students and researchers change their plan inside the app.
  const inApp = choosesOwnPlan(user);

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
          controls={<SegmentSelect value={segment} onChange={setSegment} />}
          before={
            <>
              <div className="mt-4">
                <ErrorNote message={error} />
              </div>
              {!data && !error && <p className="mt-16 text-center text-muted">…</p>}
              {data && plans.length === 0 && <NoPlans segment={segment} />}
            </>
          }
          cta={(plan, { payable, recommended: rec, dense }) => {
            const size = dense ? "md" : "lg";
            const style = buttonClass(rec ? "primary" : "outline", size, "w-full");
            if (plan.custom || (!plan.is_free && !payable && !Number(plan.monthly_price)))
              return (
                <Link href="/#contact" className={style}>
                  {p.cta.contact}
                </Link>
              );
            const usePeriod = payable ? period : "month";
            if (plan.audience === "institution")
              return (
                <Link
                  href={`/register?type=institution&plan=${encodeURIComponent(plan.slug)}&period=${usePeriod}`}
                  className={buttonClass("primary", size, "w-full")}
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
              <Link
                href={signupHref(segment, plan.is_free ? null : plan.slug, usePeriod)}
                className={style}
              >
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
