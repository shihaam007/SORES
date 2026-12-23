"use client";

import { useId, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "@/components/icons";
import { compactMoney } from "@/components/pricing/PricingTable";
import type { Interval } from "@/lib/admin-org-api";
import type { CatalogPlan, CompareGroup, CompareRow, PlanTier, Pricing } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";
import { ONBOARDING_TEXT } from "@/lib/onboarding-text";
import { PLANS_TEXT } from "@/lib/plans-text";

type PlansWords = (typeof PLANS_TEXT)["en"];
interface Bullet {
  text: string;
  soon?: boolean;
}

/**
 * What a card lists, built only from what the server enforces (limits, features) and the compare
 * rows: nothing here is shown as available unless it works today. "Coming soon" rows are marked.
 */
export function planBullets(plan: CatalogPlan, prev: CatalogPlan | undefined, compare: CompareGroup[], t: PlansWords, locale: string): Bullet[] {
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const out: Bullet[] = [];
  if (prev) out.push({ text: t.everythingIn(prev.name) });
  const L = plan.limits;
  const limit = (v: number | null | undefined, count: (n: number, shown: string) => string, unlimited: string) => {
    if (v === null) out.push({ text: unlimited });
    else if (typeof v === "number" && v > 0) out.push({ text: count(v, fmt(v)) });
  };
  limit(L.max_projects, t.bullet.max_projects, t.bullet.unlimited_projects);
  limit(L.max_forms, t.bullet.max_forms, t.bullet.unlimited_forms);
  limit(L.max_responses_per_month, t.bullet.max_responses_per_month, t.bullet.unlimited_responses);
  limit(L.max_collaborators, t.bullet.max_collaborators, t.bullet.unlimited_collaborators);
  const rows = compare.flatMap((g) => g.rows);
  // Enforced features this plan adds over the one before it.
  for (const row of rows) {
    if (row.kind === "feature" && plan.features[row.key] && !(prev && prev.features[row.key])) out.push({ text: t.rows[row.key] ?? row.key });
  }
  if (!prev) for (const row of rows) if (row.kind === "included") out.push({ text: t.rows[row.key] ?? row.key });
  // A university workspace (Scale): the workspace and supervisor review.
  const uni = rows.filter((r) => r.kind === "university" && r.tiers?.includes(plan.key) && !(prev && r.tiers?.includes(prev.key)));
  for (const key of ["workspace", "supervisor_review", "admin_dashboard", "approval_workflows"]) {
    if (uni.some((r) => r.key === key)) out.push({ text: t.rows[key] });
  }
  for (const row of rows) {
    if (row.kind === "soon" && row.tiers?.includes(plan.key) && !(prev && row.tiers?.includes(prev.key))) {
      out.push({ text: t.rows[row.key] ?? row.key, soon: true });
    }
  }
  return out;
}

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

/** Academic / Standard pricing (a radio group). Academic prices need academic verification at checkout. */
/**
 * Academic or Industry prices, as a dropdown that sits beside the Monthly / Annual switch.
 * Academic prices need an academic verification before a paid plan opens.
 */
export function PricingToggle({ value, onChange }: { value: Pricing; onChange: (p: Pricing) => void }) {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale].pricing;
  const id = useId();
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {t.label}
      </label>
      <select
        id={id}
        name="pricing"
        value={value}
        onChange={(e) => onChange(e.target.value as Pricing)}
        className="h-[46px] min-w-40 cursor-pointer appearance-none rounded-full border border-line bg-white pe-10 ps-5 text-sm font-semibold text-primary shadow-soft outline-none transition-colors hover:border-primary-hover focus:border-primary-hover focus:ring-2 focus:ring-highlight"
      >
        <option value="academic">{t.academic}</option>
        <option value="standard">{t.standard}</option>
      </select>
      <ChevronDownIcon aria-hidden className="pointer-events-none absolute end-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

/** The pricing dropdown and the Monthly / Annual switch side by side, with what the choice means. */
export function PlanControls({
  pricing,
  onPricing,
  period,
  onPeriod,
}: {
  pricing: Pricing;
  onPricing: (p: Pricing) => void;
  period: Interval;
  onPeriod: (p: Interval) => void;
}) {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale].pricing;
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
      <p className="flex items-center gap-2 text-sm text-muted">
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pricing === "academic" ? "bg-highlight text-primary-hover" : "bg-page text-muted"}`}
        >
          {pricing === "academic" ? t.academicHint : t.standardHint}
        </span>
      </p>
      <div className="flex items-center gap-2 sm:gap-3">
        <PricingToggle value={pricing} onChange={onPricing} />
        <BillingToggle value={period} onChange={onPeriod} />
      </div>
    </div>
  );
}

function Price({ plan, period }: { plan: CatalogPlan; period: Interval }) {
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale].plan;
  const money = (v: string) => compactMoney(v, plan.currency, locale);
  if (plan.key === "free") {
    return (
      <div className="mt-5">
        <p className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[40px] leading-none tracking-tight text-primary">{money("0")}</span>
          <span className="text-sm text-muted">{o.perMonth}</span>
        </p>
        <p className="mt-2 min-h-6 text-sm text-muted">{PLANS_TEXT[locale].freeForever}</p>
      </div>
    );
  }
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

function CardBody({
  plan,
  prev,
  compare,
  period,
  selected,
}: {
  plan: CatalogPlan;
  prev?: CatalogPlan;
  compare: CompareGroup[];
  period: Interval;
  selected?: boolean;
}) {
  const { locale } = useLocale();
  const o = ONBOARDING_TEXT[locale].plan;
  const t = PLANS_TEXT[locale];
  const bullets = planBullets(plan, prev, compare, t, locale);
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
        {bullets.map((b) =>
          b.soon ? (
            <li key={b.text} className="flex gap-2.5 text-muted">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-line" />
              <span dir="auto">
                {b.text}{" "}
                <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{t.comingSoon}</span>
              </span>
            </li>
          ) : (
            <li key={b.text} className="flex gap-2.5">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent" />
              <span dir="auto">{b.text}</span>
            </li>
          ),
        )}
      </ul>
    </>
  );
}

const cardBase = "relative flex flex-col rounded-2xl border-2 bg-white p-6 transition-[border-color,box-shadow,transform] duration-200";

/**
 * Plans as cards, cheapest first (pass Free first); each card lists what it adds to the one before.
 * With onSelect they are a radio group (onboarding); with cta, plain cards (/pricing).
 */
export function CatalogPlanCards({
  plans,
  compare,
  period,
  selected,
  onSelect,
  cta,
  label,
}: {
  plans: CatalogPlan[];
  compare: CompareGroup[];
  period: Interval;
  selected?: PlanTier;
  onSelect?: (key: PlanTier) => void;
  cta?: (plan: CatalogPlan) => ReactNode;
  label?: string;
}) {
  const cols =
    plans.length === 1 ? "mx-auto max-w-md" : plans.length >= 4 ? "md:grid-cols-2 xl:grid-cols-4" : plans.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2 md:max-w-[760px] md:mx-auto";
  if (onSelect) {
    return (
      <fieldset className={`grid gap-4 ${cols}`}>
        {label && <legend className="sr-only">{label}</legend>}
        {plans.map((plan, i) => {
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
              <CardBody plan={plan} prev={plans[i - 1]} compare={compare} period={period} selected={on} />
            </label>
          );
        })}
      </fieldset>
    );
  }
  return (
    <div className={`grid gap-4 ${cols}`}>
      {plans.map((plan, i) => (
        <article
          key={plan.slug}
          className={`${cardBase} ${plan.recommended ? "border-accent shadow-lift" : "border-line"}`}
        >
          <CardBody plan={plan} prev={plans[i - 1]} compare={compare} period={period} />
          {cta && <div className="mt-auto pt-6">{cta(plan)}</div>}
        </article>
      ))}
    </div>
  );
}

function CompareCell({ row, plan }: { row: CompareRow; plan: CatalogPlan }) {
  const { locale } = useLocale();
  const t = PLANS_TEXT[locale];
  const no = (
    <span className="text-muted/60" aria-label={t.notIncluded}>
      —
    </span>
  );
  const yes = (
    <span aria-label={t.included}>
      <CheckIcon className="mx-auto size-5 text-accent" />
    </span>
  );
  switch (row.kind) {
    case "limit": {
      const v = plan.limits[row.key as keyof CatalogPlan["limits"]];
      if (v === null) return <span className="font-semibold text-primary">{t.unlimited}</span>;
      if (!v) return no;
      return <span className="tabular-nums text-primary">{new Intl.NumberFormat(locale).format(v)}</span>;
    }
    case "feature":
      return plan.features[row.key] ? yes : no;
    case "included":
      return yes;
    case "soon":
      return row.tiers?.includes(plan.key) ? (
        <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">{t.comingSoon}</span>
      ) : (
        no
      );
    case "university":
      return row.tiers?.includes(plan.key) ? (
        <span title={t.universityNote} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-hover">
          <CheckIcon className="size-4 shrink-0 text-accent" />
          <span className="sr-only">{t.university}</span>
        </span>
      ) : (
        no
      );
  }
}

/** "Compare all features": every plan side by side; limits are the enforced numbers. */
export function CompareTable({ plans, compare }: { plans: CatalogPlan[]; compare: CompareGroup[] }) {
  const { locale } = useLocale();
  const t = PLANS_TEXT[locale];
  return (
    <section aria-labelledby="compare-title" className="mt-20">
      <div className="text-center">
        <h2 id="compare-title" className="font-display text-[28px] leading-tight text-primary sm:text-[36px]">
          {t.compareTitle}
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted">{t.compareSubtitle}</p>
      </div>
      <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-white shadow-soft">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">{t.compareTitle}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="sticky start-0 z-10 bg-white px-5 py-4 text-start font-semibold text-muted">
                {t.feature}
              </th>
              {plans.map((p) => (
                <th key={p.key} scope="col" className="px-4 py-4 text-center">
                  <span className="block font-display text-lg text-primary">{p.name}</span>
                  {p.recommended && (
                    <span className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent">
                      {ONBOARDING_TEXT[locale].plan.recommended}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          {compare.map((g) => (
            <tbody key={g.group}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={plans.length + 1}
                  className="bg-page px-5 pb-2 pt-4 text-start text-xs font-semibold uppercase tracking-wider text-primary-hover"
                >
                  {t.groups[g.group]}
                  {g.group === "teams" && (
                    <span className="ms-2 font-normal normal-case tracking-normal text-muted">
                      {t.university} · {t.universityNote}
                    </span>
                  )}
                </th>
              </tr>
              {g.rows.map((row) => (
                <tr key={row.key} className="border-t border-line/70">
                  <th scope="row" className="sticky start-0 z-10 bg-white px-5 py-3 text-start font-normal text-primary">
                    {t.rows[row.key] ?? row.key}
                  </th>
                  {plans.map((p) => (
                    <td key={p.key} className="px-4 py-3 text-center">
                      <CompareCell row={row} plan={p} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
