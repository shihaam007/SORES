"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CatalogPlanCards, CompareTable, PlanControls } from "@/components/onboarding/CatalogPlans";
import { VerificationDialog } from "@/components/checkout/VerificationDialog";
import { compactMoney } from "@/components/pricing/PricingTable";
import { PlanUsageCard } from "@/components/onboarding/PlanUsage";
import { PageHeader } from "@/components/PageHeader";
import { Button, ErrorNote, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { useAuth } from "@/lib/auth";
import { PRICE_LIST, billingApi, checkoutApi, choosesOwnPlan, type Catalog, type CatalogPlan, type PlanTier, type Pricing, type VerificationStatus } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";

/**
 * Your plan: what you have and use, and the plans to move to. Free starts at once; a paid plan goes to
 * /checkout and opens only after the payment is confirmed (backend/billing/checkout.py).
 */
export default function PlanPage() {
  const { user, refresh } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const c = CHECKOUT_TEXT[locale];
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [preferred,setPreferred] = useState("");
  const [period, setPeriod] = useState<Interval>("year");
  // The price list shown: academic (needs an academic verification) or standard. Starts from the account's own.
  const [pricing, setPricing] = useState<Pricing>(() => (user?.account_type === "industry" ? "standard" : "academic"));
  const [busy, setBusy] = useState<PlanTier | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Academic verification: asked once (a pending or verified request is not asked again).
  const [verification, setVerification] = useState<VerificationStatus>("");
  const [asking, setAsking] = useState<CatalogPlan | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      const choice = sessionStorage.getItem("sores.planChoice");
      if (choice) {
        const [segment, interval, key] = choice.split("/");
        setPricing(segment === "industry" ? "standard" : "academic");
        setPeriod(interval === "month" ? "month" : "year");
        setPreferred(key);
        sessionStorage.removeItem("sores.planChoice");
      }
      billingApi
        .pricing()
        .then((d) => setCatalog(d.catalog))
        .catch(() => setError(c.errors.generic));
      checkoutApi
        .verification()
        .then((d) => setVerification(d.verification?.status ?? ""))
        .catch(() => setVerification(""));
    }, 0);
    return () => clearTimeout(id);
  }, [c.errors.generic]);

  if (!choosesOwnPlan(user) && !user?.subscription) {
    return (
      <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-8 sm:py-14">
        <PageHeader title={o.pageTitle} subtitle={o.managed} />
      </div>
    );
  }

  const sub = user?.subscription ?? null;
  const plans = catalog ? [catalog.free, ...catalog.plans[PRICE_LIST[pricing]]] : [];
  const currentSlug = sub && !sub.awaiting_payment ? sub.plan.slug : null;
  // People on an active paid plan change it with the SORES team (no self-service downgrades or proration).
  const onPaid = !!sub && sub.status === "active" && !sub.plan.is_free;

  async function choose(plan: CatalogPlan) {
    if (plan.key !== "free" && pricing === "academic" && (verification === "" || verification === "rejected")) return setAsking(plan);
    setBusy(plan.key);
    setError(null);
    try {
      const res = await checkoutApi.start({ plan: plan.key, billing_period: period, pricing });
      await refresh();
      router.push(res.next);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : c.errors.generic);
    }
  }

  const date = (iso: string) => new Intl.DateTimeFormat(locale === "so" ? "en-GB" : locale, { dateStyle: "medium" }).format(new Date(iso));

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader title={o.pageTitle} subtitle={c.plan.subtitle} />

      {sub && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-4 shadow-soft">
          <div>
            <p className="text-sm text-muted">{c.plan.current}</p>
            <p className="font-display text-xl text-primary">
              {sub.plan.name}{" "}
              <span className="ms-1 rounded-full bg-page px-2.5 py-0.5 align-middle font-sans text-xs font-semibold text-primary">
                {sub.awaiting_payment ? c.plan.status.pending_payment : (c.plan.status[sub.status as keyof typeof c.plan.status] ?? sub.status)}
              </span>
            </p>
            {sub.current_period_end && !sub.awaiting_payment && <p className="mt-0.5 text-xs text-muted">{c.plan.renews(date(sub.current_period_end))}</p>}
          </div>
          {sub.awaiting_payment && (
            <Link href="/checkout" className={buttonClass("primary")}>{c.banner.action}</Link>
          )}
        </div>
      )}

      <div className="mt-6">{user?.plan_usage && <PlanUsageCard usage={user.plan_usage} />}</div>

      <div className="mb-6">
        <PlanControls pricing={pricing} onPricing={setPricing} period={period} onPeriod={setPeriod} />
      </div>
      <ErrorNote message={error} />
      {onPaid && (
        <p className="mb-4 text-center text-sm text-muted">
          {c.plan.paidLocked}{" "}
          <Link href="/support" className="font-semibold text-primary-hover underline-offset-2 hover:underline">{c.plan.contact}</Link>
        </p>
      )}
      {catalog && (
        <>
          <CatalogPlanCards
            plans={plans}
            compare={catalog.compare}
            period={period}
            cta={(plan) => {
              const isCurrent = plan.slug === currentSlug;
              const label = isCurrent ? c.plan.current : plan.key === "free" ? c.plan.useFree : c.plan.choose(plan.name);
              return (
                <Button
                  size="lg"
                  variant={plan.recommended && !isCurrent ? "primary" : "outline"}
                  className={preferred === plan.key ? "w-full ring-4 ring-accent-light" : "w-full"}
                  disabled={isCurrent || onPaid || busy !== null}
                  onClick={() => choose(plan)}
                >
                  {busy === plan.key ? "…" : label}
                </Button>
              );
            }}
          />
          <CompareTable plans={plans} compare={catalog.compare} />
        </>
      )}
      {asking && (
        <VerificationDialog
          billed={c.dialog.billed(period === "year", compactMoney(period === "year" ? asking.annual_total : asking.monthly, asking.currency, locale))}
          onClose={() => setAsking(null)}
          onSubmit={async (body) => {
            await checkoutApi.verify(body);
            const res = await checkoutApi.start({ plan: asking.key, billing_period: period, pricing });
            await refresh();
            router.push(res.next);
          }}
        />
      )}
    </div>
  );
}
