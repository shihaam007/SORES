"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { checkoutApi, type CheckoutPayment } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";

const EVERY_MS = 3000;
const TRIES = 40; // about two minutes
const MANUAL_EVERY_MS = 10000; // bank / cash transfers wait for the SORES team: check slowly, no time limit

/**
 * Where WaafiPay's page sends people back (through the API, which checks the payment first).
 * The status shown here always comes from the server; "returned=success" in the URL proves nothing.
 */
export default function CheckoutResultPage() {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale].result;
  const tp = CHECKOUT_TEXT[locale].pending;
  const { refresh, user } = useAuth();
  const router = useRouter();
  const [ref, setRef] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);
  const [payment, setPayment] = useState<CheckoutPayment | null>(null);
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [slow, setSlow] = useState(false);
  const [instructions, setInstructions] = useState("");
  const tries = useRef(0);

  useEffect(() => {
    const id = setTimeout(() => {
      const q = new URLSearchParams(window.location.search);
      setRef(q.get("ref"));
      setReturned(q.get("returned"));
      if (!q.get("ref")) setMissing(true);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const check = useCallback(async () => {
    if (!ref) return;
    try {
      const res = await checkoutApi.status(ref);
      setPayment(res.payment);
      setSubStatus(res.subscription_status);
      return { status: res.payment.status, online: res.payment.online, sub: res.subscription_status };
    } catch {
      setMissing(true);
      return null;
    }
  }, [ref]);

  useEffect(() => {
    if (!ref) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      const s = await check();
      tries.current += 1;
      if (stopped || !s) return;
      // Paid but the academic verification is still open: keep watching, slowly.
      const waiting = s.status === "paid" && s.sub !== "active";
      if (s.status !== "pending" && !waiting) return;
      if (!s.online || waiting) {
        timer = setTimeout(tick, MANUAL_EVERY_MS);
        return;
      }
      if (tries.current >= TRIES) return setSlow(true);
      timer = setTimeout(tick, EVERY_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ref, check]);

  const paid = payment?.status === "paid" && subStatus === "active";
  const manualPending = payment?.status === "pending" && !payment.online;
  useEffect(() => {
    if (!manualPending) return;
    checkoutApi
      .get()
      .then((d) => setInstructions(d.payment_instructions))
      .catch(() => setInstructions(""));
  }, [manualPending]);
  useEffect(() => {
    if (!paid) return;
    void refresh();
    const id = setTimeout(() => router.replace("/dashboard"), 3500);
    return () => clearTimeout(id);
  }, [paid, refresh, router]);

  const plan = user?.subscription?.plan.name ?? "";
  let body: React.ReactNode;
  if (missing) {
    body = (
      <>
        <h1 className="font-display text-[26px] text-primary">{t.unknown}</h1>
        <Actions t={t} retry />
      </>
    );
  } else if (paid) {
    body = (
      <>
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <CheckIcon className="size-7" />
        </span>
        <h1 className="mt-4 font-display text-[26px] text-primary">{t.paid}</h1>
        <p className="mt-2 text-muted">{t.paidBody(plan)}</p>
        <p className="mt-1 text-sm text-muted" aria-live="polite">{t.redirecting}</p>
        <Link href="/dashboard" className={buttonClass("primary", "md", "mt-6")}>{t.dashboard}</Link>
      </>
    );
  } else if (payment?.status === "paid") {
    // Paid, but an academic price also needs the verification before the plan opens.
    body = (
      <>
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-highlight text-primary">
          <CheckIcon className="size-7" />
        </span>
        <h1 className="mt-4 font-display text-[24px] text-primary">{tp.title}</h1>
        <p className="mt-2 text-muted" aria-live="polite">{tp.waitingVerification}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/checkout/verify" className={buttonClass("outline")}>{CHECKOUT_TEXT[locale].breakdown.verification}</Link>
          <Link href="/dashboard" className={buttonClass("ghost")}>{t.dashboard}</Link>
        </div>
      </>
    );
  } else if (manualPending && payment) {
    body = (
      <div className="text-start">
        <span aria-hidden className="mx-auto block size-3 animate-pulse rounded-full bg-amber-500" />
        <h1 className="mt-4 text-center font-display text-[26px] text-primary">{tp.title}</h1>
        <p className="mt-2 text-center text-muted">{tp.body}</p>
        <div className="mt-6 rounded-xl border border-line bg-page px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{tp.reference}</p>
          <p dir="ltr" className="mt-1 font-mono text-lg text-primary">{payment.reference}</p>
          <p className="mt-1 text-sm text-muted tabular-nums" dir="ltr">
            {payment.amount} {payment.currency}
          </p>
        </div>
        {instructions && (
          <div className="mt-4">
            <p className="text-sm font-semibold text-primary">{tp.instructions}</p>
            <p className="mt-1 whitespace-pre-line text-sm text-muted" dir="auto">{instructions}</p>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className={buttonClass("primary")}>{t.dashboard}</Link>
          <Link href="/checkout" className={buttonClass("outline")}>{CHECKOUT_TEXT[locale].latest.check}</Link>
        </div>
      </div>
    );
  } else if (payment && (payment.status === "failed" || payment.status === "cancelled")) {
    body = (
      <>
        <h1 className="font-display text-[26px] text-primary">{payment.status === "failed" ? t.failed : t.cancelled}</h1>
        {payment.failure_reason && <p className="mt-2 text-muted">{payment.failure_reason}</p>}
        <Actions t={t} retry />
      </>
    );
  } else {
    body = (
      <>
        <span aria-hidden className="mx-auto block size-10 animate-spin rounded-full border-4 border-line border-t-accent" />
        <h1 className="mt-4 font-display text-[24px] text-primary" aria-live="polite">{t.checking}</h1>
        {returned === "failure" && <p className="mt-2 text-amber-800">{t.notFinished}</p>}
        <p className="mt-2 text-sm text-muted">{slow ? t.slow : t.checkingHint}</p>
        {(slow || returned === "failure") && (
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              variant="outline"
              onClick={() => {
                tries.current = 0;
                setSlow(false);
                void check();
              }}
            >
              {t.checkAgain}
            </Button>
            <Link href="/checkout" className={buttonClass("ghost")}>{t.tryAgain}</Link>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[560px] px-4 py-16 text-center sm:px-8">
      <div className="rounded-2xl border border-line bg-white px-6 py-10 shadow-soft">
        {body}
        {payment && !manualPending && (
          <p className="mt-6 text-xs text-muted" dir="auto">
            {t.reference}: <span dir="ltr" className="font-mono">{payment.reference}</span>
          </p>
        )}
      </div>
    </div>
  );
}

function Actions({ t, retry }: { t: (typeof CHECKOUT_TEXT)["en"]["result"]; retry?: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap justify-center gap-3">
      {retry && <Link href="/checkout" className={buttonClass("primary")}>{t.tryAgain}</Link>}
      <Link href="/dashboard" className={buttonClass("outline")}>{t.dashboard}</Link>
    </div>
  );
}
