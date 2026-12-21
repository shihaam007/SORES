"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorText } from "@/components/admin/AdminKit";
import { CheckIcon } from "@/components/icons";
import { NoPlans, PricingTable, SegmentSelect, periodAmount, type Segment } from "@/components/pricing/PricingTable";
import { Button, ErrorNote, buttonClass } from "@/components/ui";
import { formatMoney, type Interval } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import { billingApi, recommendedPlan, type PayMethod, type PlansResponse, type PublicPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";
import { PRICING_TEXT } from "@/lib/pricing-text";

/**
 * Step 3 of sign-up (and /plan later): plans from Admin; Free starts at once, a paid plan is
 * requested with a payment method and opens only after the SORES team confirms the payment.
 */
export function PlanPicker({
  finishHref = "/dashboard",
  onLater,
  initialPeriod = "month",
  initialPlan = "",
}: {
  finishHref?: string;
  onLater?: () => void;
  initialPeriod?: Interval;
  /** Plan picked on /pricing: its section (Academic / Industry) is the one shown. */
  initialPlan?: string;
}) {
  const { user, refresh } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const bt = ORG_TEXT[locale].billing;
  const [data, setData] = useState<PlansResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const pt = PRICING_TEXT[locale];
  const [period, setPeriod] = useState<Interval>(initialPeriod);
  const [segmentChoice, setSegment] = useState<Segment | null>(null);
  const [paying, setPaying] = useState<PublicPlan | null>(null);
  const [method, setMethod] = useState<PayMethod | "">("");
  const [reference, setReference] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      billingApi
        .plans()
        .then(setData)
        .catch((e) => setLoadError(errorText(e, o.plan.loadError)));
    }, 0);
    return () => clearTimeout(id);
  }, [o.plan.loadError]);

  const choose = async (plan: PublicPlan, provider: PayMethod | "" = "", ref = "") => {
    setPending(true);
    setError(null);
    try {
      const billing_period = plan.is_free ? undefined : periodAmount(plan, period) ? period : "month";
      await billingApi.choose({ plan: plan.slug, billing_period, provider, reference: ref.trim() });
      await refresh();
      setPaying(null);
    } catch (e) {
      setError(errorText(e, o.plan.loadError));
    } finally {
      setPending(false);
    }
  };

  const sub = user?.subscription;
  const free = data?.plans.find((p) => p.is_free);

  // Already decided: active, or waiting for the payment to be confirmed.
  if (sub && !paying) {
    const awaiting = sub.awaiting_payment;
    return (
      <div className="step-enter mx-auto max-w-lg text-center">
        <span
          aria-hidden
          className={`mx-auto grid size-14 place-items-center rounded-full ${awaiting ? "bg-highlight text-primary-hover" : "bg-primary-hover text-white"}`}
        >
          <CheckIcon className="size-7" />
        </span>
        <h2 className="mt-5 font-display text-[28px] leading-tight">
          {awaiting ? o.plan.done.awaitingTitle : o.plan.done.activeTitle(sub.plan.name)}
        </h2>
        <p className="mt-3 text-muted">{awaiting ? o.plan.done.awaitingBody(sub.plan.name) : o.plan.done.activeBody}</p>
        {awaiting && sub.pending_payment && (
          <p className="mt-3 text-sm text-muted">
            {bt.provider[sub.pending_payment.provider]} · {formatMoney(sub.pending_payment.amount, sub.pending_payment.currency, locale)}
            {sub.pending_payment.reference && (
              <>
                {" · "}
                <span dir="ltr">{sub.pending_payment.reference}</span>
              </>
            )}
          </p>
        )}
        <ErrorNote message={error} />
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link href={finishHref} className={buttonClass("primary", "lg")}>
            {o.plan.done.dashboard}
          </Link>
          {awaiting && free && (
            <Button variant="outline" size="lg" disabled={pending} onClick={() => choose(free)}>
              {o.plan.done.useFree(free.name)}
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (paying) {
    const payPeriod: Interval = periodAmount(paying, period) ? period : "month";
    const payAmount = periodAmount(paying, payPeriod) ?? paying.price;
    return (
      <form
        className="step-enter mx-auto max-w-lg"
        onSubmit={(e) => {
          e.preventDefault();
          if (!method) return setError(o.plan.pay.chooseMethod);
          choose(paying, method, reference);
        }}
      >
        <h2 className="text-center font-display text-[28px] leading-tight">{o.plan.pay.title(paying.name)}</h2>
        <p className="mt-2 text-center text-muted">
          {formatMoney(payAmount ?? "0", paying.currency, locale)} {bt.interval[payPeriod]} · {o.plan.pay.subtitle}
        </p>

        <section className="mt-6 rounded-xl border border-line bg-surface p-4 text-sm">
          <h3 className="font-semibold">{o.plan.pay.howTo}</h3>
          <p className="mt-1 whitespace-pre-line text-muted">{data?.payment_instructions || o.plan.pay.noInstructions}</p>
        </section>

        <fieldset className="mt-6">
          <legend className="mb-2 text-sm font-medium text-primary">{o.plan.pay.method}</legend>
          <div className="grid grid-cols-2 gap-2">
            {data?.payment_methods.map((m) => (
              <label
                key={m.value}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                  method === m.value ? "border-primary-hover bg-highlight/60" : "border-line bg-white hover:border-primary/30"
                }`}
              >
                <input
                  type="radio"
                  name="method"
                  value={m.value}
                  checked={method === m.value}
                  onChange={() => {
                    setMethod(m.value);
                    setError(null);
                  }}
                  className="sr-only"
                />
                {bt.provider[m.value] ?? m.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-5 block">
          <span className="mb-1.5 block text-sm font-medium text-primary">{o.plan.pay.reference}</span>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={120}
            dir="ltr"
            className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
          />
          <span className="mt-1 block text-xs text-muted">{o.plan.pay.referenceHint}</span>
        </label>

        <div className="mt-4">
          <ErrorNote message={error} />
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setPaying(null);
              setError(null);
            }}
          >
            {o.plan.pay.cancel}
          </Button>
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? o.plan.pay.pending : o.plan.pay.submit}
          </Button>
        </div>
      </form>
    );
  }

  // Same layout as /pricing: Academic / Industry and Monthly / Yearly. It opens on the section of the
  // plan picked on /pricing (or the account's plan), with that plan marked "Your choice".
  const segment: Segment =
    segmentChoice ??
    data?.plans.find((p) => p.slug === initialPlan)?.segment ??
    data?.plans.find((p) => p.slug === user?.subscription?.plan.slug)?.segment ??
    (user?.signup_type === "industry" ? "industry" : "academic");
  const plans = data?.plans.filter((p) => (p.segment ?? "academic") === segment) ?? [];
  const picked = plans.some((p) => p.slug === initialPlan);
  const recommended = data ? (picked ? initialPlan : recommendedPlan(plans, user?.signup_type)) : null;
  return (
    <div className="step-enter">
      <PricingTable
        eyebrow={o.steps.plan}
        title={o.plan.title}
        subtitle={o.plan.subtitle}
        plans={plans}
        period={period}
        onPeriod={setPeriod}
        recommended={recommended}
        badge={picked ? pt.selected : undefined}
        controls={<SegmentSelect value={segment} onChange={setSegment} />}
        before={
          <>
            {user?.signup_type === "lecturer" && user.role !== "lecturer" && (
              <p className="mt-6 rounded-lg border border-line bg-surface px-4 py-3 text-sm">{o.plan.lecturerNote}</p>
            )}
            <div className="mt-4">
              <ErrorNote message={loadError ?? error} />
            </div>
            {data && plans.length === 0 && <NoPlans segment={segment} />}
            {!data && !loadError && <p className="mt-10 text-center text-muted">…</p>}
          </>
        }
        cta={(p, { payable, recommended: rec }) => {
          const plan = p as PublicPlan;
          if (plan.is_free)
            return (
              <Button className="w-full" size="lg" variant="outline" disabled={pending} onClick={() => choose(plan)}>
                {o.plan.startFree(plan.name)}
              </Button>
            );
          if (!payable && !periodAmount(plan, "month"))
            return (
              <Link href="/#contact" className={buttonClass("outline", "lg", "w-full")}>
                {pt.cta.contact}
              </Link>
            );
          return (
            <Button
              className="w-full"
              size="lg"
              variant={rec ? "primary" : "outline"}
              disabled={pending}
              onClick={() => {
                setError(null);
                setMethod("");
                setReference("");
                setPaying(plan);
              }}
            >
              {o.plan.choose(plan.name)}
            </Button>
          );
        }}
      />
      {onLater && (
        <p className="mt-8 text-center">
          <button type="button" onClick={onLater} className="text-sm font-medium text-muted underline-offset-2 hover:text-primary hover:underline">
            {o.plan.later}
          </button>
        </p>
      )}
    </div>
  );
}
