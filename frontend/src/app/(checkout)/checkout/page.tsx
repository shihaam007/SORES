"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CardIcon, CheckIcon, CloseIcon, UniversityIcon } from "@/components/icons";
import { USSD_WALLETS, UssdPay } from "@/components/checkout/UssdPay";
import { planBullets } from "@/components/onboarding/CatalogPlans";
import { compactMoney } from "@/components/pricing/PricingTable";
import { Button, ErrorNote, Input, buttonClass } from "@/components/ui";
import type { Interval } from "@/lib/admin-org-api";
import { ApiError, fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  PLAN_TIERS,
  PRICE_LIST,
  billingApi,
  checkoutApi,
  type Catalog,
  type CatalogPlan,
  type CheckoutMethod,
  type CheckoutMethodState,
  type CheckoutSummary,
} from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";
import { PLANS_TEXT } from "@/lib/plans-text";
import { USSD_TEXT, WALLET_NAMES, type UssdWallet } from "@/lib/ussd-text";

type T = (typeof CHECKOUT_TEXT)["en"];

/**
 * Checkout for a paid plan (Plus / Pro / Scale): billing period, payment method, summary.
 * The server sets the price and confirms the payment; nothing opens before that.
 */
export default function CheckoutPage() {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale];
  const s = t.sheet;
  const x = USSD_TEXT[locale];
  const router = useRouter();
  const { refresh } = useAuth();
  const [data, setData] = useState<CheckoutSummary | null>(null);
  const [nothing, setNothing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  // Direct USSD (first choice): a manual payment the SORES team verifies; nothing opens before that.
  const [ussd, setUssd] = useState(true);
  const [sender, setSender] = useState("");
  const [ussdRef, setUssdRef] = useState("");
  const [wallet, setWallet] = useState<UssdWallet | null>(USSD_WALLETS[0] ?? null);
  const [senderError, setSenderError] = useState<string | null>(null);
  const [seats, setSeats] = useState(1);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<"pay" | "free" | "cancel" | "period" | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  const load = useCallback(() => {
    return checkoutApi
      .get()
      .then((d) => {
        // Academic prices without a verification request yet (e.g. an old link): ask for it first.
        if (d.verification.required && (d.verification.status === "" || d.verification.status === "rejected")) {
          router.replace("/checkout/verify");
          return;
        }
        setData(d);
        setSeats(d.seats);
        setMethod((m) => m ?? d.methods.find((x) => x.available)?.key ?? null);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setNothing(true);
        else setError(e instanceof Error ? e.message : t.errors.generic);
      });
  }, [router, t.errors.generic]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    billingApi.pricing().then((p) => setCatalog(p.catalog)).catch(() => setCatalog(null));
    return () => clearTimeout(id);
  }, [load]);

  if (nothing) {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-16 text-center sm:px-8">
        <h1 className="font-display text-[28px] text-primary">{t.nothing.title}</h1>
        <p className="mt-2 text-muted">{t.nothing.body}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/dashboard" className={buttonClass("primary")}>{t.nothing.dashboard}</Link>
          <Link href="/plan" className={buttonClass("outline")}>{t.nothing.plans}</Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-8">
        <ErrorNote message={error} />
        {!error && <p className="py-16 text-center text-sm text-muted">{t.loading}</p>}
      </div>
    );
  }

  const money = (v: number | string) => compactMoney(v, data.currency, locale);
  // The server's total is for data.seats users; Scale's total follows the number chosen here.
  const perSeat = Number(data.total) / Math.max(1, data.seats);
  const users = data.plan.per_user ? seats : 1;
  const total = data.plan.per_user ? perSeat * seats : Number(data.total);
  const annual = data.billing_period === "year";
  const subtotal = annual && data.list_monthly ? Number(data.list_monthly) * 12 * users : total;
  const discount = Math.max(0, subtotal - total);
  const bank = data.methods.find((m) => m.key === "bank") ?? null;
  const usingUssd = ussd && !!bank?.available;
  const chosen = usingUssd ? bank : (data.methods.find((m) => m.key === method) ?? null);
  const category = data.pricing === "standard" ? "industry" : data.plan.key === "scale" ? "university" : "individual";
  const latest = data.latest_payment;
  const pendingOnline = latest?.status === "pending" && latest.online;
  const pendingManual = latest?.status === "pending" && !latest.online;
  const locked = pendingOnline || pendingManual || busy !== null;
  const catalogPlan = catalog?.plans[PRICE_LIST[data.pricing]].find((p) => p.key === data.plan.key) ?? null;

  async function pay() {
    if (!chosen || busy || !agree) return;
    if (usingUssd && !sender.trim()) {
      setSenderError(x.senderRequired);
      return;
    }
    setSenderError(null);
    setBusy("pay");
    setError(null);
    setErrors({});
    try {
      const res = await checkoutApi.pay({
        method: chosen.key,
        phone: chosen.kind === "wallet" ? phone : undefined,
        reference: usingUssd
          ? `USSD ${wallet ? WALLET_NAMES[wallet] : ""} from ${sender.trim()}${ussdRef.trim() ? ` · ref ${ussdRef.trim()}` : ""}`.slice(0, 120)
          : chosen.kind === "manual"
            ? reference
            : undefined,
        seats: data!.plan.per_user ? seats : undefined,
      });
      if (res.status === "redirect") {
        window.location.assign(res.redirect_url);
        return;
      }
      // Bank / cash transfer: the pending screen (it opens by itself once the SORES team confirms it).
      router.push(`/checkout/result?ref=${encodeURIComponent(res.payment.reference)}`);
    } catch (e) {
      setBusy(null);
      setErrors(fieldErrors(e));
      setError(e instanceof Error ? e.message : t.errors.generic);
    }
  }

  /** Monthly or annual: the server re-prices the waiting plan. */
  async function changePeriod(period: Interval) {
    if (!data || period === data.billing_period || locked || !data.plan.key) return;
    setBusy("period");
    setError(null);
    try {
      await checkoutApi.start({ plan: data.plan.key, billing_period: period, pricing: data.pricing, seats });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  async function chooseFree() {
    setBusy("free");
    setError(null);
    try {
      await checkoutApi.start({ plan: "free", billing_period: "month" });
      await refresh();
      router.replace("/dashboard");
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : t.errors.generic);
    }
  }

  async function cancel() {
    setBusy("cancel");
    try {
      await checkoutApi.cancel();
    } finally {
      setBusy(null);
      load();
    }
  }

  return (
    <div className="mx-auto max-w-[1180px] px-3 py-6 sm:px-6 sm:py-10">
      <div className="rounded-[28px] border border-line bg-white p-5 shadow-lift sm:p-10">
        <div className="flex items-start justify-between gap-4">
          <h1 className="font-display text-[34px] leading-tight text-primary sm:text-[40px]">{s.title}</h1>
          <Link
            href="/plan"
            aria-label={s.close}
            title={s.close}
            className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-soft hover:text-primary"
          >
            <CloseIcon className="size-6" />
          </Link>
        </div>

        <Banners latest={latest} pendingOnline={pendingOnline} pendingManual={pendingManual} busy={busy} cancel={cancel} t={t} />

        <div className="mt-6 grid items-start gap-8 lg:grid-cols-[1fr_400px] lg:gap-10">
          <section aria-label={s.payWith} className="min-w-0">
            {catalogPlan && (
              <fieldset className="grid gap-3 sm:grid-cols-2 sm:gap-4">
                <legend className="sr-only">{s.billingCycle}</legend>
                <PeriodCard
                  plan={catalogPlan}
                  period="month"
                  selected={!annual}
                  disabled={locked}
                  money={money}
                  users={users}
                  t={t}
                  onSelect={() => changePeriod("month")}
                />
                <PeriodCard
                  plan={catalogPlan}
                  period="year"
                  selected={annual}
                  disabled={locked}
                  money={money}
                  users={users}
                  t={t}
                  onSelect={() => changePeriod("year")}
                />
              </fieldset>
            )}

            <h2 className="mt-8 text-sm font-semibold text-muted">{s.payWith}</h2>
            <fieldset className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <legend className="sr-only">{s.payWith}</legend>
              {bank && (
                <MethodTile m={{ ...bank, kind: "wallet" }} name={x.method} t={t} checked={usingUssd} onChange={() => setUssd(true)} />
              )}
              {data.methods.map((m) => (
                <MethodTile
                  key={m.key}
                  m={m}
                  t={t}
                  checked={!usingUssd && m.key === method}
                  onChange={() => {
                    setUssd(false);
                    setMethod(m.key);
                  }}
                />
              ))}
            </fieldset>

            {usingUssd && (
              <UssdPay
                x={x}
                plan={data.plan.name}
                category={category}
                annual={annual}
                amount={money(total)}
                total={total}
                wallet={wallet}
                onWallet={setWallet}
                instructions={data.payment_instructions}
                sender={sender}
                reference={ussdRef}
                onSender={(v) => {
                  setSender(v);
                  setSenderError(null);
                }}
                onReference={setUssdRef}
                senderError={senderError}
                disabled={locked}
              />
            )}
            {ussd && bank && !bank.available && <p className="mt-4 text-sm text-amber-800">{x.unavailable}</p>}

            {!usingUssd && chosen?.kind === "wallet" && (
              <div className="mt-5 max-w-md">
                <Input
                  id="phone"
                  label={t.method.phone}
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  placeholder="61 234 5678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-invalid={!!errors.phone}
                  aria-describedby="phone-hint"
                />
                <p id="phone-hint" className={`mt-1.5 text-xs ${errors.phone ? "text-red-700" : "text-muted"}`}>
                  {errors.phone ?? t.method.phoneHint}
                </p>
              </div>
            )}
            {!usingUssd && chosen?.kind === "manual" && (
              <div className="mt-5 space-y-4">
                <p className="whitespace-pre-line rounded-xl bg-page px-4 py-3 text-sm text-primary">
                  {data.payment_instructions || t.method.noInstructions}
                </p>
                <div className="max-w-md">
                  <Input id="reference" label={t.method.reference} value={reference} onChange={(e) => setReference(e.target.value)} />
                  <p className="mt-1.5 text-xs text-muted">{t.method.referenceHint}</p>
                </div>
              </div>
            )}

            <label className="mt-6 flex cursor-pointer items-start gap-3 text-sm text-muted">
              <input
                type="checkbox"
                name="agree"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 cursor-pointer rounded border-line accent-primary-hover"
              />
              <span>
                {s.consent}{" "}
                <Link href="/terms" target="_blank" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
                  {s.terms}
                </Link>
                .
              </span>
            </label>

            <div className="mt-5 space-y-3">
              <ErrorNote message={Object.keys(errors).length === 1 && errors.phone ? null : error} />
              <Button size="lg" className="w-full" onClick={pay} disabled={!chosen?.available || !agree || busy !== null || pendingManual}>
                {busy === "pay" ? (usingUssd ? x.submitting : t.paying) : busy === "period" ? s.switching : usingUssd ? x.submit : chosen?.kind === "manual" ? t.sendTransfer : t.pay(money(total))}
              </Button>
              <p className="text-center text-xs text-muted">{chosen && chosen.kind !== "manual" ? t.method.secure : t.summary.opensAfter}</p>
            </div>
          </section>

          <aside aria-labelledby="summary-title" className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft lg:sticky lg:top-6">
            <h2 id="summary-title" className="bg-primary px-6 py-4 text-sm font-semibold text-white">
              {s.summary}
            </h2>
            <div className="px-6 pb-2 pt-6">
              <p className="font-display text-[30px] leading-tight text-primary">{data.plan.name}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-page px-2.5 py-0.5 font-semibold text-primary">
                  {data.pricing === "academic" ? t.breakdown.academic : t.breakdown.standard}
                </span>
                {data.verification.required && (
                  <Link
                    href="/checkout/verify"
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      data.verification.status === "verified" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {t.breakdown.verification}: {t.verify.status[data.verification.status]}
                  </Link>
                )}
              </p>
              {catalog && <Included data={data} catalog={catalog} title={t.breakdown.included} />}
            </div>

            <dl className="mt-4 space-y-3 border-t border-line px-6 py-5 text-sm">
              <Row label={s.billingCycle}>{annual ? t.summary.annual : t.summary.monthly}</Row>
              {data.plan.per_user && (
                <Row label={t.summary.users}>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" aria-label={t.summary.fewer} onClick={() => setSeats((n) => Math.max(1, n - 1))} disabled={seats <= 1 || pendingManual}>
                      −
                    </Button>
                    <input
                      aria-label={t.summary.users}
                      type="number"
                      min={1}
                      max={data.max_seats}
                      value={seats}
                      disabled={pendingManual}
                      onChange={(e) => setSeats(Math.min(data.max_seats, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                      className="w-14 rounded-lg border border-line px-2 py-1 text-center tabular-nums"
                    />
                    <Button variant="outline" size="sm" aria-label={t.summary.more} onClick={() => setSeats((n) => Math.min(data.max_seats, n + 1))} disabled={pendingManual}>
                      +
                    </Button>
                  </div>
                </Row>
              )}
              {data.unit_monthly && (
                <Row label={t.breakdown.title}>
                  <span className="tabular-nums">
                    {money(data.unit_monthly)}
                    {annual ? ` ${t.breakdown.months(12)}` : ""}
                    {data.plan.per_user ? ` ${t.breakdown.users(users)}` : ""}
                  </span>
                </Row>
              )}
              <Row label={s.subtotal}>
                <span className="tabular-nums">{money(subtotal)}</span>
              </Row>
              {discount > 0 && (
                <Row label={s.discount}>
                  <span className="tabular-nums text-emerald-800">−{money(discount)}</span>
                </Row>
              )}
              <div className="flex items-baseline justify-between border-t border-line pt-4">
                <dt className="font-semibold text-primary">{s.total}</dt>
                <dd className="font-display text-[28px] tabular-nums text-primary">{money(total)}</dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2 border-t border-line bg-page/50 px-6 py-4 text-sm">
              <Link href="/plan" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
                {t.otherPlan}
              </Link>
              <button type="button" onClick={chooseFree} disabled={busy !== null} className="text-start font-semibold text-primary-hover underline-offset-2 hover:underline disabled:opacity-60">
                {t.useFree}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Banners({
  latest,
  pendingOnline,
  pendingManual,
  busy,
  cancel,
  t,
}: {
  latest: CheckoutSummary["latest_payment"];
  pendingOnline: boolean;
  pendingManual: boolean;
  busy: string | null;
  cancel: () => void;
  t: T;
}) {
  if (!latest) return null;
  if (latest.status === "failed" || latest.status === "cancelled") {
    return (
      <div role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-semibold">{latest.status === "failed" ? t.latest.failed : t.latest.cancelled}</p>
        {latest.failure_reason && <p className="mt-0.5">{latest.failure_reason}</p>}
        <p className="mt-0.5">{t.latest.tryAgain}</p>
      </div>
    );
  }
  if (!pendingOnline && !pendingManual) return null;
  const href = `/checkout/result?ref=${encodeURIComponent(latest.reference)}`;
  return (
    <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-highlight/40 px-4 py-3 text-sm text-primary">
      <p>{pendingOnline ? t.latest.pendingOnline : t.latest.pendingManual(latest.reference)}</p>
      <div className="flex gap-2">
        <Link href={href} className={buttonClass("outline", "sm")}>
          {t.latest.check}
        </Link>
        {pendingOnline && (
          <Button variant="ghost" size="sm" onClick={cancel} disabled={busy !== null}>
            {t.cancel}
          </Button>
        )}
      </div>
    </div>
  );
}

/** "Billed monthly" / "Billed annually" with the price per month and per year (from the catalog). */
function PeriodCard({
  plan,
  period,
  selected,
  disabled,
  money,
  users,
  t,
  onSelect,
}: {
  plan: CatalogPlan;
  period: Interval;
  selected: boolean;
  disabled: boolean;
  money: (v: number | string) => string;
  users: number;
  t: T;
  onSelect: () => void;
}) {
  const s = t.sheet;
  const annual = period === "year";
  const monthly = Number(annual ? plan.annual_monthly : plan.monthly);
  const yearly = annual ? Number(plan.annual_total) : Number(plan.monthly) * 12;
  const save = annual ? Math.round((1 - Number(plan.annual_monthly) / Number(plan.monthly)) * 100) : 0;
  return (
    <label
      className={`relative block rounded-2xl border p-5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover sm:p-6 ${
        selected ? "border-primary-hover bg-tint" : "border-line bg-white hover:border-primary/30"
      } ${disabled && !selected ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      <input type="radio" name="billing_period" value={period} checked={selected} disabled={disabled} onChange={onSelect} className="sr-only" />
      <span className="flex items-center justify-between gap-2">
        <span className="font-semibold text-primary">{annual ? s.billedAnnually : s.billedMonthly}</span>
        {save > 0 && <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{s.save(save)}</span>}
      </span>
      <span className="mt-4 block font-display text-[26px] leading-tight tabular-nums text-primary">
        {plan.per_user ? s.perUserMonth(money(monthly)) : s.perMonth(money(monthly))}
      </span>
      <span className="mt-2 block text-sm tabular-nums text-muted">{s.perYear(money(yearly * users))}</span>
    </label>
  );
}

const PhoneGlyph = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
    <path d="M10.5 18.5h3" />
  </svg>
);

function MethodTile({ m, t, checked, onChange, name }: { m: CheckoutMethodState; t: T; checked: boolean; onChange: () => void; name?: string }) {
  const words = t.method[m.key];
  const Icon = m.kind === "card" ? CardIcon : m.kind === "manual" ? UniversityIcon : PhoneGlyph;
  const on = checked && m.available;
  return (
    <label
      title={name ?? words.hint}
      className={`relative flex min-h-[92px] flex-col justify-between gap-2 rounded-xl border p-3.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
        !m.available
          ? "cursor-not-allowed border-line bg-page/60"
          : on
            ? "cursor-pointer border-2 border-primary-hover bg-white text-primary-hover"
            : "cursor-pointer border-line bg-white hover:border-primary/30"
      }`}
    >
      <input type="radio" name="method" value={m.key} checked={checked} disabled={!m.available} onChange={onChange} className="sr-only" />
      <span className="flex items-start justify-between gap-2">
        <Icon className={`size-6 ${on ? "text-primary-hover" : m.available ? "text-primary" : "text-muted"}`} />
        {on && (
          <span aria-hidden className="grid size-5 place-items-center rounded-full bg-primary-hover text-white">
            <CheckIcon className="size-3" />
          </span>
        )}
      </span>
      <span>
        <span className={`block text-[15px] font-semibold leading-tight ${m.available ? "" : "text-muted"} ${on ? "text-primary-hover" : m.available ? "text-primary" : ""}`}>
          {name ?? (m.kind === "manual" ? t.sheet.bankShort : words.name)}
        </span>
        {!m.available && (
          <span className="mt-1 inline-block whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            {m.reason === "disabled" ? t.method.disabled : t.method.unavailable}
          </span>
        )}
      </span>
    </label>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-end text-primary">{children}</dd>
    </div>
  );
}

/** The plan's features (enforced limits and features; "Coming soon" marked), from the catalog. */
function Included({ data, catalog, title }: { data: CheckoutSummary; catalog: Catalog; title: string }) {
  const { locale } = useLocale();
  const list = [catalog.free, ...catalog.plans[PRICE_LIST[data.pricing]]];
  const i = list.findIndex((p) => p.key === data.plan.key);
  if (i < 0 || !PLAN_TIERS.includes(list[i].key)) return null;
  const bullets = planBullets(list[i], list[i - 1], catalog.compare, PLANS_TEXT[locale], locale);
  return (
    <div className="mt-5">
      <p className="sr-only">{title}</p>
      <ul className="space-y-2.5 text-sm">
        {bullets.map((b) => (
          <li key={b.text} className={`flex gap-2.5 ${b.soon ? "text-muted" : "text-primary"}`}>
            <span
              aria-hidden
              className={`mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border ${b.soon ? "border-line" : "border-accent text-accent"}`}
            >
              {!b.soon && <CheckIcon className="size-3" />}
            </span>
            <span>
              {b.text}
              {b.soon && <span className="ms-1 text-xs text-amber-800">· {PLANS_TEXT[locale].comingSoon}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
