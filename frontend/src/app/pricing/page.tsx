"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { BillingToggle, CatalogPlanCards, CompareTable } from "@/components/onboarding/CatalogPlans";
import { SegmentSelect, type Segment } from "@/components/pricing/PricingTable";
import { ErrorNote, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { useAuth } from "@/lib/auth";
import { billingApi, choosesOwnPlan, type Catalog } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";
import { PLANS_TEXT } from "@/lib/plans-text";
import { PRICING_TEXT } from "@/lib/pricing-text";

/**
 * Public pricing: the same Plus / Pro / Scale plans as /onboarding (backend/billing/catalog.py).
 * Sign-up asks nothing about plans: people pick Academic / Industry and a plan on /onboarding.
 */
export default function PricingPage() {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const o = ONBOARDING_TEXT[locale];
  const t = PLANS_TEXT[locale];
  const { user } = useAuth();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<Segment>("academic");
  const [period, setPeriod] = useState<Interval>("year");

  useEffect(() => {
    const id = setTimeout(() => {
      // /pricing?for=industry opens the industry plans.
      if (new URLSearchParams(window.location.search).get("for") === "industry") setSegment("industry");
      billingApi
        .pricing()
        .then((d) => setCatalog(d.catalog))
        .catch(() => setError(p.loadError));
    }, 0);
    return () => clearTimeout(id);
  }, [p.loadError]);

  // Signed-in students and researchers change their plan inside the app.
  const href = user?.onboarding_completed === false ? "/onboarding" : choosesOwnPlan(user) ? "/plan" : "/register";

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-hover">{p.eyebrow}</p>
          <h1 className="mt-3 font-display text-[36px] leading-tight text-primary sm:text-[48px]">{p.title}</h1>
          <p className="mx-auto mt-3 max-w-2xl text-muted">{p.subtitle}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <SegmentSelect value={segment} onChange={setSegment} />
            <BillingToggle value={period} onChange={setPeriod} />
          </div>
          {segment === "academic" && <p className="mt-4 text-sm font-semibold text-emerald-800">{o.type.discounts}</p>}
        </div>

        <div className="mt-10">
          <ErrorNote message={error} />
          {!catalog && !error && <p className="mt-16 text-center text-muted">…</p>}
          {catalog && (
            <>
              <CatalogPlanCards
                key={segment}
                plans={[catalog.free, ...catalog.plans[segment]]}
                compare={catalog.compare}
                period={period}
                cta={(plan) => (
                  <Link href={href} onClick={() => sessionStorage.setItem("sores.planChoice", [segment, period, plan.key].join("/"))}
                    className={buttonClass(plan.recommended ? "primary" : "outline", "lg", "w-full")}>
                    {plan.key === "free" ? t.useFree : p.cta.choose(plan.name)}
                  </Link>
                )}
              />
              <CompareTable plans={[catalog.free, ...catalog.plans[segment]]} compare={catalog.compare} />
            </>
          )}
        </div>

        <div className="mt-10 flex flex-col items-center gap-2 text-center text-sm text-muted">
          <p>
            <Link href={href} className="font-semibold text-primary-hover underline-offset-2 hover:underline">
              {p.cta.start}
            </Link>{" "}
            · {p.forever}
          </p>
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
