"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { CheckIcon, GraduationIcon, LockIcon } from "@/components/icons";
import { Button, Card, ErrorNote, Input, buttonClass } from "@/components/ui";
import { ApiError, fieldErrors } from "@/lib/api";
import type { CheckoutMethod, CheckoutPayment } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { THESIS_ACCESS_EVENT, thesisApi, type ThesisCheckout } from "@/lib/thesis-api";
import { THESIS_TEXT, type ThesisText } from "@/lib/thesis-text";
import { USSD_RECEIVER, telHref } from "@/lib/ussd-text";

type Phase = "choose" | "redirecting" | "checking" | "waiting" | "paid" | "failed";

export default function ThesisCheckoutPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />}>
      <Checkout />
    </Suspense>
  );
}

/**
 * Pay $30 once for the AI Thesis Agent. The server sets the price and confirms the payment with the gateway
 * (or the SORES team for transfers); this page only starts the payment and shows its status.
 */
function Checkout() {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const c = tx.checkout;
  const params = useSearchParams();
  const returnedRef = params.get("ref");
  const [data, setData] = useState<ThesisCheckout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<CheckoutMethod | null>(null);
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [phase, setPhase] = useState<Phase>(returnedRef ? "checking" : "choose");
  const [payment, setPayment] = useState<CheckoutPayment | null>(null);

  const show = useCallback((p: CheckoutPayment | null, unlocked: boolean) => {
    setPayment(p);
    if (unlocked) {
      setPhase("paid");
      window.dispatchEvent(new Event(THESIS_ACCESS_EVENT));
    } else if (p?.status === "pending") setPhase(p.online ? "checking" : "waiting");
    else if (p && (p.status === "failed" || p.status === "cancelled")) setPhase("failed");
    else setPhase("choose");
  }, []);

  useEffect(() => {
    let alive = true;
    thesisApi
      .checkout()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setMethod((m) => m ?? d.methods.find((x) => x.available)?.key ?? null);
        if (!returnedRef) show(d.latest_payment, d.access.has_access);
      })
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [returnedRef, show, tx.errors.load]);

  // Back from the payment page (or an online payment still open): ask the server until it is settled.
  useEffect(() => {
    if (phase !== "checking") return;
    let alive = true;
    let tries = 0;
    const ask = () => {
      const req = returnedRef
        ? thesisApi.paymentByReference(returnedRef)
        : payment
          ? thesisApi.paymentStatus(payment.id)
          : null;
      if (!req) return;
      req
        .then((s) => {
          if (!alive) return;
          if (s.access.has_access || s.payment.status !== "pending") show(s.payment, s.access.has_access);
          else if (++tries < 40) timer = setTimeout(ask, 3000);
        })
        .catch(() => alive && setPhase("failed"));
    };
    let timer = setTimeout(ask, 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [phase, returnedRef, payment, show]);

  async function pay() {
    if (!method || !data) return;
    setError(null);
    setErrors({});
    setPhase("redirecting");
    try {
      const res = await thesisApi.pay({ method, phone, reference });
      if (res.status === "redirect") {
        window.location.assign(res.redirect_url);
        return;
      }
      setPayment(res.payment);
      setPhase("waiting");
    } catch (e) {
      setPhase("choose");
      if (e instanceof ApiError) {
        setErrors(fieldErrors(e));
        setError(e.message);
      } else setError(tx.errors.generic);
    }
  }

  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const price = tx.price(data.price, data.currency);
  const chosen = data.methods.find((m) => m.key === method);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[28px] leading-tight sm:text-[32px]">{c.title}</h1>
        <Link href="/thesis" className={buttonClass("ghost", "sm")}>
          {c.back}
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card className="p-6">
          {phase === "paid" || data.access.has_access ? (
            <Result tone="good" title={data.access.has_access && phase !== "paid" ? c.already : c.paid}>
              <Link href="/thesis" className={buttonClass("primary", "md", "mt-5")}>
                {c.open}
              </Link>
            </Result>
          ) : phase === "waiting" ? (
            <Result tone="wait" title={c.waiting}>
              <p className="mt-2 text-sm text-muted">{c.waitingManual}</p>
              {payment && <p className="mt-3 font-mono text-xs text-muted" dir="ltr">{payment.reference}</p>}
            </Result>
          ) : phase === "checking" ? (
            <Result tone="wait" title={c.checking} />
          ) : (
            <>
              {phase === "failed" && (
                <div className="mb-5">
                  <ErrorNote message={payment?.failure_reason || c.failed} />
                </div>
              )}
              <h2 className="text-sm font-semibold text-muted">{c.payWith}</h2>
              <fieldset className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <legend className="sr-only">{c.payWith}</legend>
                {data.methods.map((m) => (
                  <label
                    key={m.key}
                    className={`flex min-h-16 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-hover ${
                      method === m.key ? "border-accent bg-highlight/50 font-semibold text-accent" : "border-line bg-white hover:border-primary/40"
                    } ${m.available ? "" : "cursor-not-allowed opacity-50"}`}
                  >
                    <input
                      type="radio"
                      name="method"
                      className="sr-only"
                      value={m.key}
                      checked={method === m.key}
                      disabled={!m.available}
                      onChange={() => setMethod(m.key)}
                    />
                    {c.methods[m.key] ?? m.key}
                    {!m.available && <span className="text-xs font-normal text-muted">{c.unavailable}</span>}
                  </label>
                ))}
              </fieldset>

              {chosen?.kind === "wallet" && (
                <div className="mt-5 max-w-md">
                  <Input
                    id="phone"
                    label={c.phone}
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
                    {errors.phone ?? c.phoneHint}
                  </p>
                </div>
              )}

              {chosen?.kind === "manual" && <ManualPay c={c} price={price} instructions={data.payment_instructions} />}
              {chosen?.kind === "manual" && (
                <div className="mt-4 max-w-md">
                  <Input id="reference" label={c.reference} value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
                  <p className="mt-1.5 text-xs text-muted">{c.referenceHint}</p>
                </div>
              )}

              {error && (
                <div className="mt-5">
                  <ErrorNote message={error} />
                </div>
              )}
              <Button size="lg" className="mt-6 w-full sm:w-auto" disabled={!chosen?.available || phase === "redirecting"} onClick={pay}>
                {phase === "redirecting" ? c.paying : c.pay(price)}
              </Button>
              <p className="mt-4 flex gap-2 text-xs text-muted">
                <LockIcon className="size-3.5 shrink-0" />
                {c.secure}
              </p>
            </>
          )}
        </Card>

        <Card className="h-fit p-6">
          <h2 className="text-sm font-semibold text-muted">{c.summary}</h2>
          <div className="mt-4 flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-highlight text-accent">
              <GraduationIcon className="size-5" />
            </span>
            <p className="font-medium text-primary">{c.item}</p>
          </div>
          <div className="mt-6 flex items-baseline justify-between border-t border-line pt-4">
            <span className="text-sm text-muted">{c.total}</span>
            <span className="font-display text-3xl text-primary">{price}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Result({ tone, title, children }: { tone: "good" | "wait"; title: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="py-6 text-center">
      <span
        className={`mx-auto grid size-12 place-items-center rounded-full ${tone === "good" ? "bg-green-100 text-green-700" : "bg-highlight text-accent"}`}
      >
        {tone === "good" ? <CheckIcon className="size-6" /> : <span className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      </span>
      <h2 className="mt-4 text-lg font-semibold text-primary">{title}</h2>
      {children}
    </div>
  );
}

function ManualPay({ c, price, instructions }: { c: ThesisText["checkout"]; price: string; instructions: string }) {
  const { number, name } = USSD_RECEIVER;
  if (!number && !instructions) return null; // nothing to tell yet: the reference field is enough
  return (
    <div className="mt-5 rounded-xl bg-page px-4 py-3 text-sm">
      <p className="font-semibold text-primary">{c.instructions}</p>
      {number ? (
        <p className="mt-1.5 text-primary">
          {price} →{" "}
          <a href={telHref(number)} className="font-semibold text-accent underline-offset-2 hover:underline" dir="ltr">
            {number}
          </a>{" "}
          ({name})
        </p>
      ) : null}
      {instructions && <p className="mt-1.5 whitespace-pre-line text-muted">{instructions}</p>}
    </div>
  );
}
