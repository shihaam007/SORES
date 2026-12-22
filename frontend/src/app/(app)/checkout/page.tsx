"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckoutSteps } from "@/components/checkout/CheckoutSteps";
import { CheckIcon } from "@/components/icons";
import { planBullets } from "@/components/onboarding/CatalogPlans";
import { PageHeader } from "@/components/PageHeader";
import { compactMoney } from "@/components/pricing/PricingTable";
import { Button, ErrorNote, Input, buttonClass } from "@/components/ui";
import { ApiError, fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PLAN_TIERS, PRICE_LIST, billingApi, checkoutApi, type Catalog, type CheckoutMethod, type CheckoutMethodState, type CheckoutSummary } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";
import { PLANS_TEXT } from "@/lib/plans-text";

type T = (typeof CHECKOUT_TEXT)["en"];

/**
 * Checkout for a paid plan (Plus / Pro / Scale). The server sets the price and confirms the payment;
 * this page only collects the method and sends the person to WaafiPay's secure page.
 */
export default function CheckoutPage() {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale];
  const router = useRouter();
  const { refresh } = useAuth();
  const [data, setData] = useState<CheckoutSummary | null>(null);
  const [nothing, setNothing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [seats, setSeats] = useState(1);
  const [busy, setBusy] = useState<"pay" | "free" | "cancel" | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  const load = useCallback(() => {
    checkoutApi
      .get()
      .then((d) => {
        // Academic prices: verification comes first (step 1).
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
  const total = data.plan.per_user ? perSeat * seats : Number(data.total);
  const chosen = data.methods.find((m) => m.key === method) ?? null;
  const latest = data.latest_payment;

  async function pay() {
    if (!chosen || busy) return;
    setBusy("pay");
    setError(null);
    setErrors({});
    try {
      const res = await checkoutApi.pay({
        method: chosen.key,
        phone: chosen.kind === "wallet" ? phone : undefined,
        reference: chosen.kind === "manual" ? reference : undefined,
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

  const pendingOnline = latest?.status === "pending" && latest.online;
  const pendingManual = latest?.status === "pending" && !latest.online;

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-8 sm:py-10">
      <CheckoutSteps current="checkout" academic={data.verification.required} />
      <PageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />

      {latest && (latest.status === "failed" || latest.status === "cancelled") && (
        <div role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">{latest.status === "failed" ? t.latest.failed : t.latest.cancelled}</p>
          {latest.failure_reason && <p className="mt-0.5">{latest.failure_reason}</p>}
          <p className="mt-0.5">{t.latest.tryAgain}</p>
        </div>
      )}
      {pendingOnline && (
        <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-soft">
          <p className="text-primary">{t.latest.pendingOnline}</p>
          <div className="flex gap-2">
            <Link href={`/checkout/result?ref=${encodeURIComponent(latest.reference)}`} className={buttonClass("outline", "sm")}>
              {t.latest.check}
            </Link>
            <Button variant="ghost" size="sm" onClick={cancel} disabled={busy !== null}>
              {t.cancel}
            </Button>
          </div>
        </div>
      )}
      {pendingManual && (
        <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-highlight/40 px-4 py-3 text-sm text-primary">
          <p>{t.latest.pendingManual(latest.reference)}</p>
          <Link href={`/checkout/result?ref=${encodeURIComponent(latest.reference)}`} className={buttonClass("outline", "sm")}>
            {t.latest.check}
          </Link>
        </div>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <section aria-labelledby="method-title" className="rounded-2xl border border-line bg-white p-5 shadow-soft sm:p-6">
          <h2 id="method-title" className="font-display text-lg text-primary">
            {t.method.title}
          </h2>
          <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
            <legend className="sr-only">{t.method.title}</legend>
            {data.methods.map((m) => (
              <MethodOption key={m.key} m={m} t={t} checked={m.key === method} onChange={() => setMethod(m.key)} />
            ))}
          </fieldset>

          {chosen?.kind === "wallet" && (
            <div className="mt-5 max-w-sm">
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
          {chosen?.kind === "manual" && (
            <div className="mt-5 space-y-4">
              <p className="whitespace-pre-line rounded-lg bg-page px-4 py-3 text-sm text-primary">
                {data.payment_instructions || t.method.noInstructions}
              </p>
              <div className="max-w-sm">
                <Input id="reference" label={t.method.reference} value={reference} onChange={(e) => setReference(e.target.value)} />
                <p className="mt-1.5 text-xs text-muted">{t.method.referenceHint}</p>
              </div>
            </div>
          )}
          {chosen && chosen.kind !== "manual" && <p className="mt-4 text-xs text-muted">{t.method.secure}</p>}

          <div className="mt-6 space-y-3">
            <ErrorNote message={Object.keys(errors).length === 1 && errors.phone ? null : error} />
            <Button size="lg" className="w-full sm:w-auto sm:min-w-64" onClick={pay} disabled={!chosen?.available || busy !== null || pendingManual}>
              {busy === "pay" ? t.paying : chosen?.kind === "manual" ? t.sendTransfer : t.pay(money(total))}
            </Button>
          </div>
        </section>

        <aside aria-labelledby="summary-title" className="rounded-2xl border border-line bg-white p-5 shadow-soft sm:p-6 lg:sticky lg:top-6">
          <h2 id="summary-title" className="font-display text-lg text-primary">
            {t.summary.title}
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <Row label={t.summary.plan}>
              <span className="font-semibold text-primary">{data.plan.name}</span>
            </Row>
            <Row label={t.pricing.label}>
              {data.pricing === "academic" ? t.breakdown.academic : t.breakdown.standard}
            </Row>
            {data.verification.required && (
              <Row label={t.breakdown.verification}>
                <Link href="/checkout/verify" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
                  {t.verify.status[data.verification.status]}
                </Link>
              </Row>
            )}
            <Row label={t.summary.period}>
              {data.billing_period === "year" ? t.summary.annual : t.summary.monthly}
            </Row>
            {data.unit_monthly && (
              <Row label="">
                <span className="text-muted">
                  {data.plan.per_user ? t.summary.perUserMonth(money(data.unit_monthly)) : t.summary.perMonth(money(data.unit_monthly))}
                  {" · "}
                  {data.billing_period === "year" ? t.summary.billedYearly : t.summary.billedMonthly}
                </span>
              </Row>
            )}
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
                    className="w-16 rounded-lg border border-line px-2 py-1 text-center tabular-nums"
                  />
                  <Button variant="outline" size="sm" aria-label={t.summary.more} onClick={() => setSeats((n) => Math.min(data.max_seats, n + 1))} disabled={pendingManual}>
                    +
                  </Button>
                </div>
              </Row>
            )}
          </dl>
          <Breakdown data={data} seats={seats} money={money} t={t} />
          <div className="mt-5 flex items-baseline justify-between border-t border-line pt-4">
            <span className="font-semibold text-primary">{t.summary.total}</span>
            <span className="font-display text-[28px] tabular-nums text-primary">{money(total)}</span>
          </div>
          <p className="mt-3 text-xs text-muted">{t.summary.opensAfter}</p>
          {catalog && <Included data={data} catalog={catalog} title={t.breakdown.included} />}
          <div className="mt-5 flex flex-col gap-2 border-t border-line pt-4 text-sm">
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
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

function MethodOption({ m, t, checked, onChange }: { m: CheckoutMethodState; t: T; checked: boolean; onChange: () => void }) {
  const words = t.method[m.key];
  return (
    <label
      className={`relative flex gap-3 rounded-xl border-2 p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
        !m.available ? "cursor-not-allowed border-line bg-page/60 opacity-70" : checked ? "cursor-pointer border-accent" : "cursor-pointer border-line hover:border-primary/30"
      }`}
    >
      <input type="radio" name="method" value={m.key} checked={checked} disabled={!m.available} onChange={onChange} className="sr-only" />
      <span
        aria-hidden
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${checked && m.available ? "border-accent bg-accent text-white" : "border-line bg-white text-transparent"}`}
      >
        <CheckIcon className="size-3" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-primary">{words.name}</span>
        <span className="block text-xs text-muted">{words.hint}</span>
        {!m.available && (
          <span className="mt-1.5 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
            {m.reason === "disabled" ? t.method.disabled : t.method.unavailable}
          </span>
        )}
      </span>
    </label>
  );
}

/** Unit price x months x users, and what annual billing saves (from the server's prices). */
function Breakdown({ data, seats, money, t }: { data: CheckoutSummary; seats: number; money: (v: number | string) => string; t: T }) {
  if (!data.unit_monthly) return null;
  const months = data.billing_period === "year" ? 12 : 1;
  const users = data.plan.per_user ? seats : 1;
  const saving = data.list_monthly && months === 12 ? (Number(data.list_monthly) - Number(data.unit_monthly)) * 12 * users : 0;
  return (
    <div className="mt-4 rounded-lg bg-page px-3 py-2.5 text-xs text-muted">
      <p className="font-semibold text-primary">{t.breakdown.title}</p>
      <p className="mt-1 tabular-nums">
        {money(data.unit_monthly)}
        {data.plan.per_user ? ` ${t.breakdown.perUser}` : ""}
        {months > 1 ? ` ${t.breakdown.months(months)}` : ""}
        {data.plan.per_user ? ` ${t.breakdown.users(users)}` : ""}
      </p>
      {saving > 0 && <p className="mt-0.5 text-emerald-800">{t.breakdown.annualSaving(money(saving))}</p>}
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
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-sm font-semibold text-primary">{title}</p>
      <ul className="mt-2 space-y-1.5 text-xs">
        {bullets.map((b) => (
          <li key={b.text} className={`flex gap-2 ${b.soon ? "text-muted" : "text-primary"}`}>
            {b.soon ? <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-line" /> : <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-accent" />}
            <span>
              {b.text}
              {b.soon && <span className="ms-1 text-amber-800">· {PLANS_TEXT[locale].comingSoon}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
