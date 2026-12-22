"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckoutSteps } from "@/components/checkout/CheckoutSteps";
import { GraduationIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Button, ErrorNote, Input, buttonClass } from "@/components/ui";
import { ApiError, fieldErrors } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { billingApi, checkoutApi, type CheckoutSummary } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";

const TONE = {
  "": "bg-page text-muted",
  pending: "bg-amber-50 text-amber-800",
  verified: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
} as const;

/**
 * Step 1 for academic prices: institutional email + institution name, reviewed by the SORES team.
 * The plan opens only when it is paid and verified (backend/billing/verification.py).
 */
export default function VerifyPage() {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale];
  const v = t.verify;
  const router = useRouter();
  const { refresh } = useAuth();
  const [data, setData] = useState<CheckoutSummary | null>(null);
  const [email, setEmail] = useState("");
  const [institution, setInstitution] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"send" | "standard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [hasStandard, setHasStandard] = useState(false);

  const load = useCallback(() => {
    checkoutApi
      .get()
      .then((d) => {
        if (!d.verification.required) return router.replace("/checkout");
        setData(d);
        setEmail((e) => e || d.verification.institutional_email || "");
        setInstitution((i) => i || d.verification.institution_name || "");
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) router.replace("/plan");
        else setError(e instanceof Error ? e.message : t.errors.generic);
      });
  }, [router, t.errors.generic]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  // Is the same plan offered at standard prices (Plus is academic only)?
  useEffect(() => {
    if (!data?.plan.key) return;
    billingApi
      .pricing()
      .then((p) => setHasStandard(p.catalog.plans.industry.some((x) => x.key === data.plan.key)))
      .catch(() => setHasStandard(false));
  }, [data?.plan.key]);

  if (!data) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-10 sm:px-8">
        <ErrorNote message={error} />
        {!error && <p className="py-16 text-center text-sm text-muted">{t.loading}</p>}
      </div>
    );
  }

  const status = data.verification.status;
  const showForm = status === "" || status === "rejected" || editing;

  async function send() {
    setBusy("send");
    setError(null);
    setErrors({});
    try {
      await checkoutApi.verify({ institutional_email: email.trim(), institution_name: institution.trim() });
      setEditing(false);
      setBusy(null);
      load();
    } catch (e) {
      setBusy(null);
      setErrors(fieldErrors(e));
      setError(e instanceof Error ? e.message : t.errors.generic);
    }
  }

  async function useStandard() {
    if (!data?.plan.key) return;
    setBusy("standard");
    setError(null);
    try {
      const res = await checkoutApi.start({ plan: data.plan.key, billing_period: data.billing_period, seats: data.seats, pricing: "standard" });
      await refresh();
      router.push(res.next);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : t.errors.generic);
    }
  }

  return (
    <div className="mx-auto max-w-[760px] px-4 py-8 sm:px-8 sm:py-10">
      <CheckoutSteps current="verify" academic />
      <PageHeader eyebrow={v.eyebrow} title={v.title} subtitle={v.subtitle} />

      <section className="mt-6 rounded-2xl border border-line bg-white p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-display text-lg text-primary">
            <GraduationIcon className="size-5 text-accent" />
            {data.plan.name}
          </p>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE[status]}`}>{v.status[status]}</span>
        </div>

        {status === "pending" && !editing && (
          <div className="mt-4 space-y-2 text-sm">
            <p className="text-primary">{v.pendingBody}</p>
            <p className="text-muted" dir="auto">
              {data.verification.institution_name} · <span dir="ltr">{data.verification.institutional_email}</span>
            </p>
          </div>
        )}
        {status === "verified" && <p className="mt-4 text-sm text-primary">{v.verifiedBody}</p>}
        {status === "rejected" && (
          <div role="status" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <p>{v.rejectedBody}</p>
            {data.verification.review_note && <p className="mt-1 font-medium" dir="auto">{data.verification.review_note}</p>}
          </div>
        )}

        {showForm && (
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div>
              <Input
                id="institutional_email"
                type="email"
                label={v.email}
                autoComplete="email"
                dir="ltr"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!errors.institutional_email}
                aria-describedby="email-hint"
              />
              <p id="email-hint" className={`mt-1.5 text-xs ${errors.institutional_email ? "text-red-700" : "text-muted"}`}>
                {errors.institutional_email ?? v.emailHint}
              </p>
            </div>
            <div>
              <Input
                id="institution_name"
                label={v.institution}
                placeholder={v.institutionPlaceholder}
                required
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                aria-invalid={!!errors.institution_name}
              />
              {errors.institution_name && <p className="mt-1.5 text-xs text-red-700">{errors.institution_name}</p>}
            </div>
            <ErrorNote message={Object.keys(errors).length ? null : error} />
            <Button type="submit" size="lg" disabled={busy !== null || !email.trim() || !institution.trim()}>
              {busy === "send" ? v.sending : status === "rejected" ? v.resubmit : v.submit}
            </Button>
          </form>
        )}

        {(status === "pending" || status === "verified") && !editing && (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/checkout" className={buttonClass("primary", "lg")}>
              {v.continue}
            </Link>
            {status === "pending" && (
              <Button variant="ghost" onClick={() => setEditing(true)}>
                {v.resubmit}
              </Button>
            )}
          </div>
        )}
      </section>

      <div className="mt-5 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-5">
        {hasStandard ? (
          <button type="button" onClick={useStandard} disabled={busy !== null} className="text-start font-semibold text-primary-hover underline-offset-2 hover:underline disabled:opacity-60">
            {v.useStandard}
          </button>
        ) : (
          <span className="text-muted">{v.noStandard}</span>
        )}
        <Link href="/plan" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
          {v.otherPlan}
        </Link>
      </div>

      <aside className="mt-8 rounded-xl bg-page px-4 py-3 text-sm text-muted">
        <p className="font-semibold text-primary">{v.why}</p>
        <p className="mt-0.5">{v.whyBody}</p>
      </aside>
    </div>
  );
}
