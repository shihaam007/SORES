"use client";

import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { compactMoney } from "@/components/pricing/PricingTable";
import type { Interval } from "@/lib/admin-org-api";
import type { CatalogKey, CatalogPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";

/** Percent saved per month by paying yearly (e.g. $45 -> $30 = 33%). */
export function annualSaving(plan: CatalogPlan) {
  const m = Number(plan.monthly);
  return m > 0 ? Math.round((1 - Number(plan.annual_monthly) / m) * 100) : 0;
}

/** Monthly / Annual switch (a radio group, so arrow keys move between the two). */
export function BillingToggle({ value, onChange }: { value: Interval; onChange: (p: Interval) => void }) {
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale].plan;
  const options: { key: Interval; label: string }[] = [
    { key: "month", label: o.monthly },
    { key: "year", label: o.annual },
  ];
  return (
    <fieldset className="inline-flex rounded-full border border-line bg-white p-1 shadow-soft">
      <legend className="sr-only">{o.period}</legend>
      {options.map((opt) => (
        <label
          key={opt.key}
          className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
            value === opt.key ? "bg-primary text-white" : "text-muted hover:text-primary"
          }`}
        >
          <input
            type="radio"
            name="billing-period"
            value={opt.key}
            checked={value === opt.key}
            onChange={() => onChange(opt.key)}
            className="sr-only"
          />
          {opt.label}
        </label>
      ))}
    </fieldset>
  );
}

function Price({ plan, period }: { plan: CatalogPlan; period: Interval }) {
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale].plan;
  const money = (v: string) => compactMoney(v, plan.currency, locale);
  const yearly = period === "year";
  const saving = annualSaving(plan);
  return (
    <div className="mt-5">
      <p className="flex flex-wrap items-baseline gap-x-1.5">
        {yearly && (
          <span className="text-lg text-muted line-through decoration-1" aria-hidden>
            {money(plan.monthly)}
          </span>
        )}
        <span className="font-display text-[40px] leading-none tracking-tight text-primary">
          {money(yearly ? plan.annual_monthly : plan.monthly)}
        </span>
        <span className="text-sm text-muted">{plan.per_user ? o.perUserMonth : o.perMonth}</span>
      </p>
      <p className="mt-2 flex min-h-6 flex-wrap items-center gap-2 text-sm text-muted">
        {yearly
          ? plan.per_user
            ? o.billedYearlyPerUser(money(plan.annual_total))
            : o.billedYearly(money(plan.annual_total))
          : o.billedMonthly}
        {yearly && saving > 0 && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{o.save(saving)}</span>
        )}
      </p>
    </div>
  );
}

function CardBody({ plan, period, selected }: { plan: CatalogPlan; period: Interval; selected?: boolean }) {
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale].plan;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 font-display text-xl text-primary">
            {plan.name}
            {plan.recommended && (
              <span className="rounded-full bg-accent px-2.5 py-0.5 font-sans text-xs font-semibold text-on-accent">
                {o.recommended}
              </span>
            )}
            {plan.per_user && (
              <span className="rounded-full border border-line px-2.5 py-0.5 font-sans text-xs font-semibold text-muted">
                {o.perUser}
              </span>
            )}
          </h3>
          <p dir="auto" className="mt-1.5 text-sm text-muted">{plan.description}</p>
        </div>
        {selected !== undefined && (
          <span
            aria-hidden
            className={`grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors ${
              selected ? "border-accent bg-accent text-white" : "border-line bg-white text-transparent"
            }`}
          >
            <CheckIcon className="size-3.5" />
          </span>
        )}
      </div>
      <Price plan={plan} period={period} />
      <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm text-primary">
        {plan.features.map((f) => (
          <li key={f} className="flex gap-2.5">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent" />
            <span dir="auto">{f}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

const cardBase = "relative flex flex-col rounded-2xl border-2 bg-white p-6 transition-[border-color,box-shadow,transform] duration-200";

/** Catalog plans as cards. With onSelect they are a radio group (onboarding); with cta, plain cards (/pricing). */
export function CatalogPlanCards({
  plans,
  period,
  selected,
  onSelect,
  cta,
  label,
}: {
  plans: CatalogPlan[];
  period: Interval;
  selected?: CatalogKey;
  onSelect?: (key: CatalogKey) => void;
  cta?: (plan: CatalogPlan) => ReactNode;
  label?: string;
}) {
  const cols = plans.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2 md:max-w-[760px] md:mx-auto";
  if (onSelect) {
    return (
      <fieldset className={`grid gap-4 ${cols}`}>
        {label && <legend className="sr-only">{label}</legend>}
        {plans.map((plan) => {
          const on = plan.key === selected;
          return (
            <label
              key={plan.slug}
              className={`${cardBase} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover has-[:focus-visible]:ring-offset-2 ${
                on ? "border-accent shadow-lift" : "border-line hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"
              }`}
            >
              <input
                type="radio"
                name="plan"
                value={plan.key}
                checked={on}
                onChange={() => onSelect(plan.key)}
                className="sr-only"
              />
              <CardBody plan={plan} period={period} selected={on} />
            </label>
          );
        })}
      </fieldset>
    );
  }
  return (
    <div className={`grid gap-4 ${cols}`}>
      {plans.map((plan) => (
        <article
          key={plan.slug}
          className={`${cardBase} ${plan.recommended ? "border-accent shadow-lift" : "border-line"}`}
        >
          <CardBody plan={plan} period={period} />
          {cta && <div className="mt-auto pt-6">{cta(plan)}</div>}
        </article>
      ))}
    </div>
  );
}
