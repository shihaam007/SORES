"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorText } from "@/components/admin/AdminKit";
import { CheckIcon } from "@/components/icons";
import { Button, ErrorNote, buttonClass } from "@/components/ui";
import { formatMoney } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import { billingApi, recommendedPlan, type PayMethod, type PlansResponse, type PublicPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";

function PlanCard({
  plan,
  recommended,
  pending,
  onChoose,
}: {
  plan: PublicPlan;
  recommended: boolean;
  pending: boolean;
  onChoose: () => void;
}) {
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale].plan;
  const bt = ORG_TEXT[locale].billing;
  const limits = Object.entries(plan.limits).filter(([k]) => k in bt.limits);
  const features = Object.entries(plan.features).filter(([k, on]) => on && k in bt.features);
  const num = new Intl.NumberFormat(locale);

  return (
    <article
      className={`relative flex flex-col rounded-2xl border bg-white p-6 transition-shadow duration-200 hover:shadow-lift ${
        recommended ? "border-primary-hover ring-1 ring-primary-hover" : "border-line"
      }`}
    >
      {recommended && (
        <span className="absolute -top-3 start-6 rounded-full bg-primary-hover px-3 py-0.5 text-xs font-semibold text-white">
          {o.recommended}
        </span>
      )}
      <h3 className="font-display text-xl">{plan.name}</h3>
      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="font-display text-[34px] font-extrabold leading-none tabular-nums">
          {formatMoney(plan.price ?? "0", plan.currency, locale)}
        </span>
        <span className="text-sm text-muted">{bt.interval[plan.interval]}</span>
      </p>
      {plan.description && <p className="mt-3 text-sm text-muted">{plan.description}</p>}

      <ul className="mt-5 flex-1 space-y-2 text-sm">
        {limits.map(([k, v]) => (
          <li key={k} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
            <span>
              {bt.limits[k as keyof typeof bt.limits]}: <strong className="font-semibold">{v === null || v === undefined ? o.unlimited : num.format(v)}</strong>
            </span>
          </li>
        ))}
        {features.map(([k]) => (
          <li key={k} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
            {bt.features[k as keyof typeof bt.features]}
          </li>
        ))}
      </ul>

      <Button
        className="mt-6 w-full"
        size="lg"
        variant={recommended ? "primary" : "outline"}
        disabled={pending}
        onClick={onChoose}
      >
        {plan.is_free ? o.startFree(plan.name) : o.choose(plan.name)}
      </Button>
    </article>
  );
}

/**
 * Step 3 of sign-up (and /plan later): plans from Admin; Free starts at once, a paid plan is
 * requested with a payment method and opens only after the SORES team confirms the payment.
 */
export function PlanPicker({ finishHref = "/dashboard", onLater }: { finishHref?: string; onLater?: () => void }) {
  const { user, refresh } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  const bt = ORG_TEXT[locale].billing;
  const [data, setData] = useState<PlansResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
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
      await billingApi.choose({ plan: plan.slug, provider, reference: ref.trim() });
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
          {formatMoney(paying.price ?? "0", paying.currency, locale)} {bt.interval[paying.interval]} · {o.plan.pay.subtitle}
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

  const recommended = data ? recommendedPlan(data.plans, user?.signup_type) : null;
  return (
    <div className="step-enter">
      <h2 className="text-center font-display text-[28px] leading-tight sm:text-[32px]">{o.plan.title}</h2>
      <p className="mx-auto mt-2 max-w-xl text-center text-muted">{o.plan.subtitle}</p>
      {user?.signup_type === "lecturer" && user.role !== "lecturer" && (
        <p className="mx-auto mt-4 max-w-xl rounded-lg border border-line bg-surface px-4 py-3 text-center text-sm">
          {o.plan.lecturerNote}
        </p>
      )}
      <div className="mt-4">
        <ErrorNote message={loadError ?? error} />
      </div>
      {data && data.plans.length === 0 && <p className="mt-8 text-center text-muted">{o.plan.noPlans}</p>}
      {!data && !loadError && <p className="mt-10 text-center text-muted">…</p>}
      <div className={`mt-8 grid gap-5 ${data && data.plans.length >= 3 ? "lg:grid-cols-3" : "sm:grid-cols-2"}`}>
        {data?.plans.map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            recommended={p.slug === recommended}
            pending={pending}
            onChoose={() => {
              setError(null);
              if (p.is_free) choose(p);
              else {
                setMethod("");
                setReference("");
                setPaying(p);
              }
            }}
          />
        ))}
      </div>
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
