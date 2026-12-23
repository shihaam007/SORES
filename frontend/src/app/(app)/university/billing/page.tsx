"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Notice, PAY_TONE, SUB_TONE, Select, errorText } from "@/components/admin/AdminKit";
import { PaymentFields } from "@/components/university/PaymentFields";
import { Button, Card, ErrorNote } from "@/components/ui";
import { formatMoney, type Interval } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import type { PayMethod } from "@/lib/billing-api";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { UNI_TEXT, timeUntil } from "@/lib/uni-text";
import { priceFor, universityApi, type UniversityBilling } from "@/lib/university-api";

/** University admin: subscription status, trial / paid period, submit a payment, payment history. */
export default function UniversityBillingPage() {
  const { user, refresh } = useAuth();
  const { locale } = useLocale();
  const t = UNI_TEXT[locale];
  const o = ORG_TEXT[locale];
  const [data, setData] = useState<UniversityBilling | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    universityApi
      .billing()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)));
  }, [o.common.loadError]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  if (!data) return error ? <ErrorNote message={error} /> : <p className="text-muted">…</p>;
  const { institution: inst, subscription: sub } = data;
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const date = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : o.common.none);
  const blocked = inst.status === "rejected" || inst.status === "suspended";
  // Registered from onboarding: SORES reviews the institution first, payment comes after approval.
  const reviewFirst = inst.status === "pending" && (user?.signup_type === "university" || user?.signup_type === "organization");
  const canPay =
    !!sub &&
    !sub.plan.custom &&
    !blocked &&
    !reviewFirst &&
    !sub.pending_payment &&
    ["trial", "pending_payment", "expired", "rejected", "active"].includes(sub.status);

  return (
    <div className="space-y-6">
      {sub?.plan.custom && sub.status === "pending_payment" && <p className="rounded-xl bg-page p-4">{({en:"Custom quote requested. Payment is unavailable until terms are agreed.",so:"Qiime ayaa la codsaday. Lacag lama bixinayo ilaa heshiis laga gaaro.",ar:"تم طلب عرض سعر. لا يتاح الدفع قبل الاتفاق."})[locale]}</p>}
      <div aria-live="polite" className="space-y-3">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      {inst.status !== "approved" && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${blocked ? "border-red-200 bg-red-50 text-red-900" : "border-line bg-surface"}`}
        >
          {inst.status === "pending" && t.billing.review}
          {inst.status === "rejected" && (
            <>
              <p className="font-semibold">{t.billing.rejectedInst}</p>
              {inst.rejection_reason && (
                <p className="mt-1">
                  {t.billing.reason}: {inst.rejection_reason}
                </p>
              )}
              <p className="mt-1">{t.billing.contact}</p>
            </>
          )}
          {inst.status === "suspended" && (
            <>
              <p className="font-semibold">{t.billing.suspendedInst}</p>
              {inst.suspension_reason && (
                <p className="mt-1">
                  {t.billing.reason}: {inst.suspension_reason}
                </p>
              )}
              <p className="mt-1">{t.billing.contact}</p>
            </>
          )}
        </div>
      )}

      {!sub ? (
        <Card className="p-6 text-muted">{t.billing.noSubscription}</Card>
      ) : (
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm text-muted">{t.billing.plan}</p>
              <h2 className="font-display text-2xl font-bold">{sub.plan.name}</h2>
            </div>
            <Badge tone={SUB_TONE[sub.status]}>{o.billing.subStatus[sub.status]}</Badge>
          </div>
          <p className="mt-3 text-sm">{t.billing.statusHelp[sub.status]}</p>
          {sub.status_reason && ["rejected", "suspended", "cancelled"].includes(sub.status) && (
            <p className="mt-1 text-sm text-muted">
              {t.billing.reason}: {sub.status_reason}
            </p>
          )}
          <dl className="mt-5 grid gap-4 border-t border-line pt-5 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">{t.billing.period}</dt>
              <dd className="font-medium">{t.admin.periods[sub.billing_period]}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.billing.started}</dt>
              <dd className="font-medium">{date(sub.started_at)}</dd>
            </div>
            {sub.status === "trial" && sub.trial_ends_at ? (
              <div>
                <dt className="text-muted">{t.billing.trialEnds}</dt>
                <dd className="font-medium">{date(sub.trial_ends_at)}</dd>
                <dd className="text-xs text-primary-hover">
                  {(() => {
                    const left = timeUntil(sub.trial_ends_at);
                    return t.billing.timeLeft(left.days, left.hours);
                  })()}
                </dd>
              </div>
            ) : (
              sub.status === "active" && (
                <div>
                  <dt className="text-muted">{t.billing.periodEnds}</dt>
                  <dd className="font-medium">{date(sub.current_period_end)}</dd>
                </div>
              )
            )}
          </dl>

          {sub.pending_payment && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm">
              <p className="font-semibold">{t.billing.pendingTitle}</p>
              <p className="mt-1">
                {formatMoney(sub.pending_payment.amount, sub.pending_payment.currency, locale)} ·{" "}
                {o.billing.provider[sub.pending_payment.provider]} · <span dir="ltr">{sub.pending_payment.reference}</span>
              </p>
            </div>
          )}
        </Card>
      )}

      {sub && canPay && (
        <PayForm
          data={data}
          title={sub.plan.is_free ? KINDS_TEXT[locale].dashboard.upgradeTitle : sub.status === "active" ? t.billing.renewTitle : t.billing.payTitle}
          onDone={(d) => {
            setData(d);
            setNotice(t.billing.submitted);
            refresh().catch(() => {});
          }}
        />
      )}

      {sub && (
        <Card className="overflow-x-auto">
          <h2 className="px-5 pt-5 font-display text-lg font-semibold">{t.billing.history}</h2>
          {sub.payments.length === 0 ? (
            <p className="px-5 pb-5 pt-2 text-sm text-muted">{t.billing.noPayments}</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  {Object.values(t.billing.cols).map((h) => (
                    <th key={h} className="px-5 py-3 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sub.payments.map((p) => (
                  <tr key={p.id} className="border-b border-line-soft align-top last:border-0">
                    <td className="whitespace-nowrap px-5 py-3 text-muted">{date(p.created_at)}</td>
                    <td className="whitespace-nowrap px-5 py-3 tabular-nums">{formatMoney(p.amount, p.currency, locale)}</td>
                    <td className="px-5 py-3">{o.billing.provider[p.provider]}</td>
                    <td className="px-5 py-3" dir="ltr">
                      {p.reference || o.common.none}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={PAY_TONE[p.status]}>{o.billing.payStatus[p.status]}</Badge>
                      {p.status === "failed" && p.note && <p className="mt-1 max-w-[16rem] text-xs text-muted">{p.note}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}

function PayForm({ data, title, onDone }: { data: UniversityBilling; title: string; onDone: (d: UniversityBilling) => void }) {
  const { locale } = useLocale();
  const t = UNI_TEXT[locale];
  const sub = data.subscription!;
  // On a free plan the admin picks the paid plan to upgrade to (it starts when the payment is confirmed).
  const upgrading = !!sub.plan.is_free;
  const [target, setTarget] = useState<string | undefined>(upgrading ? data.plans[0]?.slug : undefined);
  const plan = data.plans.find((p) => p.slug === (target ?? sub.plan.slug)) ?? sub.plan;
  const [period, setPeriod] = useState<Interval>(priceFor(plan, sub.billing_period) ? sub.billing_period : "month");
  const [method, setMethod] = useState<PayMethod | "">("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const amount = priceFor(plan, period);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!method) return setError(t.payment.chooseMethod);
    if (!reference.trim()) return setError(t.payment.needReference);
    setError(null);
    setPending(true);
    try {
      onDone(await universityApi.pay({ billing_period: period, provider: method, reference: reference.trim(), plan: target }));
    } catch (err) {
      setError(errorText(err, ORG_TEXT[locale].common.loadError));
      setPending(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={submit} noValidate>
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {upgrading && data.plans.length > 1 && (
          <div className="mt-4 max-w-sm">
            <Select label={t.plan.title} value={target} onChange={(e) => setTarget(e.target.value)}>
              {data.plans.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        {upgrading && data.plans.length === 1 && <p className="mt-1 text-sm text-muted">{plan.name}</p>}
        <div role="radiogroup" aria-label={t.plan.period} className="mt-4 grid gap-3 sm:grid-cols-2">
          {(["month", "year"] as Interval[]).map((p) => {
            const price = priceFor(plan, p);
            if (!price) return null;
            const on = period === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPeriod(p)}
                className={`rounded-xl border-2 px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                  on ? "border-primary-hover bg-highlight/40" : "border-line bg-white hover:border-primary/30"
                }`}
              >
                <span className="flex items-center justify-between gap-2 text-sm font-medium">
                  {p === "month" ? t.plan.monthly : t.plan.yearly}
                  {p === "year" && plan.yearly_saving_percent ? (
                    <span className="rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-primary-hover">
                      {t.plan.save(plan.yearly_saving_percent)}
                    </span>
                  ) : null}
                </span>
                <span className="mt-1 block font-display text-xl font-extrabold">
                  {formatMoney(price, plan.currency, locale)}{" "}
                  <span className="text-sm font-normal text-muted">{p === "year" ? t.plan.perYear : t.plan.perMonth}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-6">
          <PaymentFields
            methods={data.payment_methods}
            instructions={data.payment_instructions}
            method={method}
            reference={reference}
            onMethod={(m) => {
              setMethod(m);
              setError(null);
            }}
            onReference={(r) => {
              setReference(r);
              setError(null);
            }}
            idPrefix="billing-pay"
          />
        </div>
        <div className="mt-5">
          <ErrorNote message={error} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          {amount && (
            <p className="text-sm text-muted">
              {t.payment.total}: <span className="font-semibold text-primary">{formatMoney(amount, plan.currency, locale)}</span>
            </p>
          )}
          <Button type="submit" size="lg" disabled={pending || !amount}>
            {pending ? t.billing.submitting : t.billing.submit}
          </Button>
        </div>
      </form>
    </Card>
  );
}
