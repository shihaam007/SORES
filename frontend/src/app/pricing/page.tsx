"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { BillingToggle, CatalogPlanCards, CompareTable } from "@/components/onboarding/CatalogPlans";
import { audienceOrder, kinds, words, type Audience } from "@/components/landing/Solutions";
import { ErrorNote, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { useAuth } from "@/lib/auth";
import { billingApi, checkoutApi, choosesOwnPlan, type Catalog, type CatalogPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";
import { PLANS_TEXT } from "@/lib/plans-text";
import { PRICING_TEXT } from "@/lib/pricing-text";

function readAudience(): Audience {
  const value = new URLSearchParams(window.location.search).get("for");
  if (value === "university") return value;
  if (["industry", "industries", "organization", "institution"].includes(value ?? "")) return "industries";
  return "individual";
}

export default function PricingPage() {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const o = ONBOARDING_TEXT[locale];
  const t = PLANS_TEXT[locale];
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [starting, setStarting] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>("individual");
  const segment = audience === "industries" ? "industry" : "academic";
  const plans = !catalog ? [] : audience === "university"
    ? catalog.plans.academic.filter(plan => plan.key === "scale")
    : audience === "individual"
      ? [catalog.free, ...catalog.plans.academic.filter(plan => plan.key !== "scale")]
      : catalog.plans.industry;

  function choose(next: Audience) {
    const url = new URL(window.location.href);
    url.searchParams.set("for", next);
    window.history.replaceState(null, "", url);
    setAudience(next);
  }
  const [period, setPeriod] = useState<Interval>("year");

  useEffect(() => {
    const id = setTimeout(() => {
      setAudience(readAudience());
      billingApi
        .pricing()
        .then((d) => setCatalog(d.catalog))
        .catch(() => setError(p.loadError));
    }, 0);
    return () => clearTimeout(id);
  }, [p.loadError]);

  // Signed-in students and researchers change their plan inside the app.
  const href = user?.onboarding_completed === false ? "/onboarding" : choosesOwnPlan(user) ? "/plan" : "/register";
  // Free needs no checkout: someone signed in just goes back to their dashboard.
  const planHref = (key: string) => (choosesOwnPlan(user) && user?.onboarding_completed !== false && key === "free" ? "/dashboard" : href);
  // Signed in on Free (or with an unpaid choice): a paid plan goes straight to checkout, no stop on /plan.
  const sub = user?.subscription;
  const direct = choosesOwnPlan(user) && user?.onboarding_completed !== false && !(sub && sub.status === "active" && !sub.plan.is_free);

  async function checkout(plan: CatalogPlan) {
    setStarting(plan.key);
    setError(null);
    try {
      const res = await checkoutApi.start({ plan: plan.key, billing_period: period, pricing: segment === "industry" ? "standard" : "academic" });
      await refresh();
      router.push(res.next);
    } catch (e) {
      setStarting(null);
      setError(e instanceof Error ? e.message : p.loadError);
    }
  }

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <div className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-hover">{p.eyebrow}</p>
          <h1 className="mt-3 font-display text-[36px] leading-tight text-primary sm:text-[48px]">{p.title}</h1>
          <p className="mx-auto mt-3 max-w-2xl text-muted">{audience === "individual" ? p.subtitle : words[locale].info[kinds.indexOf(audience)]}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <select aria-label={p.audience} value={audience} onChange={event => choose(event.target.value as Audience)}
              className="rounded-full border border-line bg-white px-4 py-2.5 text-sm font-semibold text-primary shadow-soft focus-visible:ring-2 focus-visible:ring-accent">
              {audienceOrder.map(i => <option key={kinds[i]} value={kinds[i]}>{words[locale].labels[i]}</option>)}
            </select>
            <BillingToggle value={period} onChange={setPeriod} />
          </div>
          {segment === "academic" && <p className="mt-4 text-sm font-semibold text-emerald-800">{o.type.discounts}</p>}
        </div>

        <div className="mt-10">
          <ErrorNote message={error} />
          {!catalog && !error && <p className="mt-16 text-center text-muted">…</p>}
          {catalog && !plans.length && <p className="text-center text-muted">{p.noPlans}</p>}
          {plans.length > 0 && catalog && (
            <>
              <CatalogPlanCards
                key={audience}
                plans={plans}
                compare={catalog.compare}
                period={period}
                cta={(plan) => direct && plan.key !== "free" ? (
                  <button type="button" disabled={starting !== null} onClick={() => checkout(plan)}
                    className={buttonClass(plan.recommended ? "primary" : "outline", "lg", "w-full")}>
                    {starting === plan.key ? "…" : p.cta.choose(plan.name)}
                  </button>
                ) : (
                  <Link href={planHref(plan.key)} onClick={() => sessionStorage.setItem("sores.planChoice", [segment, period, plan.key].join("/"))}
                    className={buttonClass(plan.recommended ? "primary" : "outline", "lg", "w-full")}>
                    {plan.key === "free" ? t.useFree : p.cta.choose(plan.name)}
                  </Link>
                )}
              />
              <CompareTable plans={plans} compare={catalog.compare} />
            </>
          )}
        </div>

        <div className="mt-10 flex flex-col items-center gap-2 text-center text-sm text-muted">
          {audience === "individual" && <p>
            <Link href={href} className="font-semibold text-primary-hover underline-offset-2 hover:underline">
              {p.cta.start}
            </Link>{" "}
            · {p.forever}
          </p>}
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
