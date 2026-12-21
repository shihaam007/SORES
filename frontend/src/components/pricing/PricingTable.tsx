"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";
import { FEATURE_KEYS, type Interval } from "@/lib/admin-org-api";
import type { PricedPlan } from "@/lib/billing-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";
import { PRICING_TEXT } from "@/lib/pricing-text";

const positive = (v: string | null | undefined) => (v !== null && v !== undefined && Number(v) > 0 ? v : null);

/** The amount charged for a period, or null when the plan can't be billed that way. */
export function periodAmount(plan: PricedPlan, period: Interval) {
  return positive(period === "year" ? plan.yearly_price : plan.monthly_price);
}

/** Money without ".00" for whole amounts ($39, $8.33). */
export function compactMoney(amount: string | number, currency: string, locale: string) {
  const n = Number(amount);
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(whole ? Math.round(n) : n);
  } catch {
    return `${whole ? Math.round(n) : n.toFixed(2)} ${currency}`;
  }
}

export interface CtaContext {
  period: Interval;
  /** Can be bought for the chosen period (false for Free and Custom plans too). */
  payable: boolean;
  recommended: boolean;
  /** Five or more cards side by side: use smaller buttons. */
  dense: boolean;
}

const GRID: Record<number, string> = {
  1: "mx-auto max-w-md",
  2: "mx-auto max-w-3xl sm:grid-cols-2",
  3: "md:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
  5: "sm:grid-cols-2 xl:grid-cols-5",
};

/**
 * The shared pricing table: a heading row (title on one side, audience + Monthly/Yearly on the other)
 * above joined plan cards. Every name, price and feature comes from the plans passed in.
 */
export function PricingTable({
  plans,
  period,
  onPeriod,
  recommended,
  badge,
  cta,
  controls,
  heading = "h2",
  eyebrow,
  title,
  subtitle,
  before,
}: {
  plans: PricedPlan[];
  period: Interval;
  onPeriod: (p: Interval) => void;
  recommended?: string | null;
  /** Text of the highlighted card's badge (default "Most popular"). */
  badge?: string;
  cta: (plan: PricedPlan, ctx: CtaContext) => ReactNode;
  /** Extra controls beside the period switch, e.g. an audience picker. */
  controls?: ReactNode;
  heading?: "h1" | "h2";
  eyebrow?: string;
  title?: string;
  subtitle?: ReactNode;
  /** Shown between the heading row and the cards (notes, errors). */
  before?: ReactNode;
}) {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const H = heading;
  const hasYearly = plans.some((pl) => periodAmount(pl, "year"));
  // No plan is sold yearly: show monthly prices whatever the caller's period is.
  const shown: Interval = hasYearly ? period : "month";
  const bestSaving = Math.max(0, ...plans.map((pl) => pl.yearly_saving_percent ?? 0));
  const grid = GRID[Math.min(plans.length, 5)] ?? GRID[5];
  // Five cards on two columns leave one alone: let it span the row until all five fit.
  const lastSpans = plans.length === 5;
  // Keep prices and buttons level across cards when only some plans offer a trial.
  const trialRow = plans.some((pl) => pl.trial_enabled);

  return (
    <div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          {eyebrow !== "" && (
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-accent">{eyebrow ?? p.eyebrow}</p>
          )}
          <H className="mt-2 font-display text-[30px] font-extrabold leading-[1.1] text-primary sm:text-[40px]">{title ?? p.title}</H>
          {subtitle !== null && <p className="mt-3 text-[15px] text-muted sm:text-base">{subtitle ?? p.subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {controls}
          {hasYearly && (
            <div role="radiogroup" aria-label={p.period} className="inline-flex rounded-full border border-line bg-white p-1 shadow-soft">
              {(["month", "year"] as Interval[]).map((key) => {
                const on = shown === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onPeriod(key)}
                    className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                      on ? "bg-primary text-white" : "text-muted hover:text-primary"
                    }`}
                  >
                    {key === "month" ? p.monthly : p.yearly}
                    {key === "year" && bestSaving > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${on ? "bg-accent text-on-accent" : "bg-highlight text-primary-hover"}`}
                      >
                        {p.save(bestSaving)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {before}

      {plans.length > 0 && (
        <div className={`mt-8 grid gap-px overflow-hidden rounded-3xl border border-line bg-line shadow-soft ${grid}`}>
          {plans.map((plan, i) => (
            <PlanColumn
              key={plan.id}
              plan={plan}
              period={shown}
              recommended={plan.slug === recommended}
              badge={badge}
              cta={cta}
              trialRow={trialRow}
              dense={plans.length >= 5}
              className={lastSpans && i === plans.length - 1 ? "sm:col-span-2 xl:col-span-1" : ""}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlanColumn({
  plan,
  period,
  recommended,
  badge,
  cta,
  trialRow,
  dense,
  className,
}: {
  plan: PricedPlan;
  period: Interval;
  recommended: boolean;
  badge?: string;
  cta: (plan: PricedPlan, ctx: CtaContext) => ReactNode;
  trialRow: boolean;
  dense: boolean;
  className: string;
}) {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  const bt = ORG_TEXT[locale].billing;
  const num = new Intl.NumberFormat(locale);
  const monthly = periodAmount(plan, "month");
  const yearly = periodAmount(plan, "year");
  const custom = !!plan.custom || (!plan.is_free && !monthly && !yearly);
  const free = !custom && (!!plan.is_free || (!monthly && !yearly));
  const showYearly = period === "year" && !!yearly;
  const payable = !free && !custom && !!periodAmount(plan, period);
  const limits = Object.entries(plan.limits).filter(([k]) => k in bt.limits);
  const features = FEATURE_KEYS.filter((k) => plan.features[k]);

  let big: string;
  let small: string;
  if (custom) {
    big = p.custom;
    small = p.contactSales;
  } else if (free) {
    big = p.free;
    small = p.forever;
  } else if (showYearly) {
    big = compactMoney(Number(yearly) / 12, plan.currency, locale);
    small = p.billedYearly(compactMoney(yearly!, plan.currency, locale));
  } else {
    big = compactMoney(monthly ?? yearly ?? "0", plan.currency, locale);
    small = period === "year" ? `${p.perMonth} · ${p.monthlyOnly}` : p.billedMonthly;
  }

  return (
    <article className={`relative flex flex-col ${dense ? "p-5 sm:p-6" : "p-6 sm:p-7"} ${recommended ? "bg-highlight/35" : "bg-white"} ${className}`}>
      {recommended && <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-accent" />}
      {/* The badge sits in its own row so names and prices stay level across cards. */}
      <p className="mb-1.5 h-5">
        {recommended && (
          <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-on-accent">{badge ?? p.popular}</span>
        )}
      </p>
      <h3 className="font-display text-lg font-bold text-primary">{plan.name}</h3>
      <p className={`mt-1.5 text-sm leading-5 text-muted ${dense ? "line-clamp-3 min-h-15" : "min-h-10"}`} title={plan.description}>
        {plan.description}
      </p>

      <div className="mt-5 flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span
          className={`font-display font-extrabold leading-none tracking-tight text-primary tabular-nums ${dense ? "text-[34px]" : "text-[40px]"}`}
        >
          {big}
        </span>
        {showYearly && plan.yearly_saving_percent ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold text-primary-hover ${recommended ? "bg-white" : "bg-highlight"}`}>
            {p.save(plan.yearly_saving_percent)}
          </span>
        ) : null}
      </div>
      <p className="mt-2 min-h-10 text-[13px] leading-5 text-muted">{small}</p>
      {trialRow && (
        <p className="mt-1 min-h-4 text-xs font-semibold text-primary-hover">
          {plan.trial_enabled && !free && !custom ? p.trial(plan.trial_days) : ""}
        </p>
      )}

      <div className="mt-5">{cta(plan, { period, payable, recommended, dense })}</div>

      {(limits.length > 0 || features.length > 0) && (
        <>
          <p className="mt-6 border-t border-line pt-5 text-xs font-semibold uppercase tracking-wide text-muted">{p.included}</p>
          <ul className="mt-3 space-y-2.5 text-sm text-primary">
            {limits.map(([k, v]) => (
              <li key={k} className="flex items-start gap-2.5">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
                <span>
                  {bt.limits[k as keyof typeof bt.limits]}:{" "}
                  <strong className="font-semibold">{v === null || v === undefined ? p.unlimited : num.format(v)}</strong>
                </span>
              </li>
            ))}
            {features.map((k) => (
              <li key={k} className="flex items-start gap-2.5">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary-hover" />
                {bt.features[k]}
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

export type Segment = "academic" | "industry";

/** The Academic / Industry picker shared by /pricing and the plan step of sign-up. */
export function SegmentSelect({ value, onChange }: { value: Segment; onChange: (s: Segment) => void }) {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{p.audience}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Segment)}
        className="appearance-none rounded-full border border-line bg-white py-2.5 ps-4 pe-10 text-sm font-semibold text-primary shadow-soft outline-none transition-colors hover:border-primary/30 focus-visible:ring-2 focus-visible:ring-primary-hover"
      >
        <option value="academic">{p.segments.academic}</option>
        <option value="industry">{p.segments.industry}</option>
      </select>
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute end-3.5 size-4 text-muted">
        <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
      </svg>
    </label>
  );
}

/** Shown when a section has no plans yet (e.g. Industry before the admin adds any). */
export function NoPlans({ segment }: { segment: Segment }) {
  const { locale } = useLocale();
  const p = PRICING_TEXT[locale];
  return (
    <div className="mt-8 rounded-3xl border border-dashed border-line bg-white p-10 text-center">
      <p className="mx-auto max-w-lg text-muted">{segment === "industry" ? p.noIndustry : p.noPlans}</p>
      <Link href="/#contact" className={buttonClass("primary", "lg", "mt-6")}>
        {p.cta.contact}
      </Link>
    </div>
  );
}
