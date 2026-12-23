"use client";

import { AudienceSelect, AudienceTitle, TeamPlans, type Audience } from "@/components/pricing/Audiences";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { BillingToggle, CatalogPlanCards, CompareTable } from "@/components/onboarding/CatalogPlans";
import type { Segment } from "@/components/pricing/PricingTable";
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
  const [kind,setKind] = useState<Audience>("individual");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<Segment>("academic");
  const [period, setPeriod] = useState<Interval>("year");

  useEffect(() => {
    const sync = () => {
      const k = new URLSearchParams(window.location.search).get("for");
      setSegment(k === "industry" ? "industry" : "academic");
      setKind(k === "organization" || k === "university" ? k : "individual");
    };
    const timer = setTimeout(sync,0);
    window.addEventListener("popstate",sync);
    return () => { clearTimeout(timer); window.removeEventListener("popstate",sync); };
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      billingApi
        .pricing()
        .then((d) => setCatalog(d.catalog))
        .catch(() => setError(p.loadError));
    }, 0);
    return () => clearTimeout(id);
  }, [p.loadError]);

  // Signed-in students and researchers change their plan inside the app.
  const href = choosesOwnPlan(user) ? "/plan" : user?.university ? "/university/billing" : user?.institution ? "/dashboard" : "/register";

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-hover">{p.eyebrow}</p>
          <h1 className="mt-3 font-display text-[36px] leading-tight text-primary sm:text-[48px]"><AudienceTitle /></h1>
          <div className="my-7 flex flex-wrap items-center justify-center gap-3">
            <AudienceSelect value={kind} onChange={next => {
              const url = new URL(window.location.href);
              url.searchParams.set("for",next);
              window.history.pushState(null,"",url);
              setKind(next);
              setSegment("academic");
            }} />
            {kind !== "organization" && <BillingToggle value={period} onChange={setPeriod} />}
          </div>
        </div>
        {kind !== "individual" ? <TeamPlans key={kind} kind={kind} period={period}/> : <>
        <div className="text-center">
          <p className="mx-auto max-w-2xl text-muted">{p.subtitle}</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
            <button type="button" aria-pressed={segment === "academic"} className="font-semibold text-accent hover:underline"
              onClick={() => {
                const next = segment === "academic" ? "industry" : "academic";
                setSegment(next);
                const url = new URL(window.location.href);
                url.searchParams.set("for",next === "industry" ? "industry" : "individual");
                window.history.replaceState(null,"",url);
              }}>
              {segment === "academic" ? "✓ " : ""}{p.segments.academic} · {o.type.discounts}
            </button>
          </div>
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
                  <Link href={href} onClick={() => sessionStorage.setItem("sores.planChoice", [segment,period,plan.key].join("/"))} className={buttonClass(plan.recommended ? "primary" : "outline", "lg", "w-full")}>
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
        </>}
      </main>
      <SiteFooter />
    </div>
  );
}
