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

/**
 * Where WaafiPay's page sends people back (through the API, which checks the payment first).
 * The status shown here always comes from the server; "returned=success" in the URL proves nothing.
 */
export default function CheckoutResultPage() {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale].result;
  const { refresh, user } = useAuth();
  const router = useRouter();
  const [ref, setRef] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);
  const [payment, setPayment] = useState<CheckoutPayment | null>(null);
  const [subStatus, setSubStatus] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [slow, setSlow] = useState(false);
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
      return res.payment.status;
    } catch {
      setMissing(true);
      return "missing";
    }
  }, [ref]);

  useEffect(() => {
    if (!ref) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      const s = await check();
      tries.current += 1;
      if (stopped || s !== "pending") return;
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
        {payment && (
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
