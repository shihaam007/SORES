"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, PAY_TONE, Pager, SUB_TONE, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { PAGE_SIZE } from "@/lib/admin-api";
import {
  FEATURE_KEYS,
  LIMIT_KEYS,
  PAY_STATUSES,
  PROVIDERS,
  SUB_STATUSES,
  billingApi,
  formatMoney,
  formatPrice,
  formatSubPrice,
  type BillingSummary,
  type PayStatus,
  type Payment,
  type PaymentMethodsAdmin,
  type Plan,
  type PlanInput,
  type Provider,
  type SubStatus,
  type Subscription,
} from "@/lib/admin-org-api";
import { ORG_TEXT, type OrgText } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";
import { uniText, type UniText } from "@/lib/uni-text";

type View = "subscriptions" | "plans" | "payments";

const actionSelect =
  "rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";

function money(amounts: Record<string, string>, locale: string) {
  const entries = Object.entries(amounts);
  return entries.length ? entries.map(([cur, amt]) => formatMoney(amt, cur, locale)).join(" + ") : formatMoney("0", "USD", locale);
}

export default function AdminSubscriptionsPage() {
  const { locale } = useLocale();
  const o = ORG_TEXT[locale];
  const b = o.billing;
  // Each view has its own address (listed under Subscriptions in the sidebar).
  const pathname = usePathname();
  const view: View = pathname.endsWith("/plans") ? "plans" : pathname.endsWith("/payments") ? "payments" : "subscriptions";
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0); // bump to reload everything after a change

  useEffect(() => {
    billingApi.summary().then(setSummary).catch(() => setSummary(null));
    billingApi.plans().then((d) => setPlans(d.results)).catch(() => setPlans([]));
  }, [version]);

  const changed = (message: string) => {
    setNotice(message);
    setVersion((v) => v + 1);
  };

  const cards = summary
    ? [
        { label: b.summary.active, value: String(summary.subscriptions.active) },
        { label: uniText(locale).admin.summary.trial, value: String(summary.subscriptions.trial ?? 0) },
        { label: uniText(locale).admin.summary.pendingVerification, value: String(summary.payments.pending.count) },
        { label: b.summary.revenue, value: money(summary.revenue_paid, locale) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="mb-8 font-display text-[32px] leading-tight">{view === "subscriptions" ? b.title : b.views[view]}</h1>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="border-t-[3px] border-t-accent p-5">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-2xl font-extrabold">{c.value}</p>
          </Card>
        ))}
      </section>

      <div className="mt-8" aria-live="polite">
        <Notice message={notice} />
      </div>

      <div className="mt-4">
        {view === "subscriptions" && <SubscriptionsView o={o} locale={locale} plans={plans} version={version} onChanged={changed} />}
        {view === "plans" && <PlansView o={o} locale={locale} plans={plans} onChanged={changed} />}
        {view === "payments" && <PaymentsView o={o} locale={locale} version={version} onChanged={changed} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ subscriptions */

type SubAction =
  | "suspend"
  | "activate"
  | "cancel"
  | "changePlan"
  | "recordPayment"
  | "approvePayment"
  | "rejectPayment"
  | "grantTrial"
  | "endTrial";

function subActions(sub: Subscription): SubAction[] {
  const uni = sub.owner.type === "institution";
  const verify: SubAction[] = sub.pending_payment ? ["approvePayment", "rejectPayment"] : [];
  const byStatus: Record<SubStatus, SubAction[]> = {
    trial: ["suspend", "endTrial", "cancel"],
    pending_payment: ["grantTrial", "recordPayment", "changePlan", "cancel"],
    pending_verification: ["cancel"],
    active: ["suspend", "cancel", "changePlan", "recordPayment"],
    rejected: ["grantTrial", "recordPayment", "cancel"],
    suspended: ["activate", "cancel", "changePlan", "recordPayment"],
    expired: uni ? ["grantTrial", "recordPayment", "cancel"] : ["activate", "cancel", "recordPayment"],
    cancelled: [],
  };
  const list = [...verify, ...byStatus[sub.status]];
  return uni ? list : list.filter((a) => a !== "grantTrial" && a !== "endTrial");
}

/** "Monthly" / "Yearly" plus the start, end and trial dates of a subscription. */
function PeriodCell({ sub, u, locale, none }: { sub: Subscription; u: UniText; locale: string; none: string }) {
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const d = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : none);
  return (
    <div className="space-y-0.5 whitespace-nowrap text-xs">
      <p className="text-sm">{u.admin.periods[sub.billing_period]}</p>
      <p>
        <span className="text-muted">{u.admin.started}:</span> {d(sub.started_at)}
      </p>
      {sub.status === "trial" && sub.trial_ends_at ? (
        <p>
          <span className="text-muted">{u.admin.trialEnds}:</span> {d(sub.trial_ends_at)}
        </p>
      ) : (
        <p>
          <span className="text-muted">{u.admin.ends}:</span> {d(sub.current_period_end)}
        </p>
      )}
    </div>
  );
}

function SubscriptionsView({
  o,
  locale,
  plans,
  version,
  onChanged,
}: {
  o: OrgText;
  locale: string;
  plans: Plan[];
  version: number;
  onChanged: (m: string) => void;
}) {
  const b = o.billing;
  const u = uniText(locale);
  const [filters, setFilters] = useState({ status: "", owner_type: "", billing_period: "", search: "", page: 1 });
  const [rows, setRows] = useState<Subscription[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ action: SubAction; sub: Subscription } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    billingApi
      .subscriptions({ ...filters, search: filters.search.trim(), page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)))
      .finally(() => setLoading(false));
  }, [filters, o.common.loadError]);

  useEffect(() => {
    const id = setTimeout(load, filters.search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, filters.search, version]);

  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={o.common.search} value={filters.search} placeholder={b.searchPlaceholder} onChange={(e) => set({ search: e.target.value })} />
        <Select label={b.cols.status} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">{b.allStatuses}</option>
          {SUB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {b.subStatus[s]}
            </option>
          ))}
        </Select>
        <Select label={b.cols.owner} value={filters.owner_type} onChange={(e) => set({ owner_type: e.target.value })}>
          <option value="">{b.owner.all}</option>
          <option value="institution">{b.owner.institution}</option>
          <option value="user">{b.owner.user}</option>
        </Select>
        <Select label={u.billing.period} value={filters.billing_period} onChange={(e) => set({ billing_period: e.target.value })}>
          <option value="">{u.admin.allPeriods}</option>
          <option value="month">{u.admin.periods.month}</option>
          <option value="year">{u.admin.periods.year}</option>
        </Select>
      </div>
      <div className="mt-3">
        <ErrorNote message={error} />
      </div>

      <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[b.cols.owner, b.cols.plan, b.cols.status, u.billing.period, b.cols.lastPayment, o.common.actions].map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-line-soft align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">{s.owner.name}</p>
                  <p className="text-xs text-muted">
                    {s.owner.type === "institution" ? b.owner.institution : b.owner.user}
                    {s.owner.email && <span dir="ltr"> · {s.owner.email}</span>}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <p>{s.plan.name}</p>
                  <p className="text-xs text-muted">{formatSubPrice(s.plan, s.billing_period, locale, { ...o.common, interval: b.interval })}</p>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={SUB_TONE[s.status]}>{b.subStatus[s.status]}</Badge>
                  {s.status_reason && s.status !== "active" && <p className="mt-1 max-w-[14rem] text-xs text-muted">{s.status_reason}</p>}
                </td>
                <td className="px-4 py-3">
                  <PeriodCell sub={s} u={u} locale={locale} none={o.common.none} />
                  {s.period_expired && (
                    <p className="mt-1">
                      <Badge tone="red">{b.expired}</Badge>
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  {s.pending_payment ? (
                    <div className="space-y-1.5">
                      <Badge tone="amber">{u.admin.toVerify}</Badge>
                      <p className="whitespace-nowrap text-xs tabular-nums">
                        {formatMoney(s.pending_payment.amount, s.pending_payment.currency, locale)} · {b.provider[s.pending_payment.provider]}
                      </p>
                      <p className="text-xs text-muted" dir="ltr">
                        {s.pending_payment.reference}
                      </p>
                      <div className="flex gap-1.5">
                        <Button size="sm" onClick={() => setDialog({ action: "approvePayment", sub: s })}>
                          {u.admin.approve}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setDialog({ action: "rejectPayment", sub: s })}>
                          {u.admin.reject}
                        </Button>
                      </div>
                    </div>
                  ) : s.latest_payment_status ? (
                    <Badge tone={PAY_TONE[s.latest_payment_status]}>{b.payStatus[s.latest_payment_status]}</Badge>
                  ) : (
                    o.common.none
                  )}
                </td>
                <td className="px-4 py-3">
                  {subActions(s).length > 0 && (
                    <select
                      aria-label={`${o.common.actions}: ${s.owner.name}`}
                      value=""
                      onChange={(e) => e.target.value && setDialog({ action: e.target.value as SubAction, sub: s })}
                      className={actionSelect}
                    >
                      <option value="">{o.common.choose}</option>
                      {subActions(s).map((a) => (
                        <option key={a} value={a}>
                          {actionLabel(a, b, u)}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  {b.empty.subscriptions}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={filters.page} count={count} pageSize={PAGE_SIZE} onPage={(page) => set({ page })} labels={o.common} />

      {dialog && (
        <SubscriptionDialog
          key={`${dialog.action}-${dialog.sub.id}`}
          {...dialog}
          o={o}
          locale={locale}
          plans={plans}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null);
            onChanged(m);
          }}
        />
      )}
    </>
  );
}

function actionLabel(a: SubAction, b: OrgText["billing"], u: UniText) {
  switch (a) {
    case "approvePayment":
      return u.admin.approve;
    case "rejectPayment":
      return u.admin.reject;
    case "grantTrial":
      return u.admin.grantTrial;
    case "endTrial":
      return u.admin.endTrial;
    default:
      return b.actions[a];
  }
}

function SubscriptionDialog({
  action,
  sub,
  o,
  locale,
  plans,
  onClose,
  onDone,
}: {
  action: SubAction;
  sub: Subscription;
  o: OrgText;
  locale: string;
  plans: Plan[];
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const b = o.billing;
  const d = b.dialog;
  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState("");
  const [pay, setPay] = useState({ amount: "", provider: "waafi_evc" as Provider, status: "paid" as PayStatus, reference: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const owner = sub.owner.name;
  const u = uniText(locale);
  const needsReason = action === "suspend" || action === "cancel" || action === "rejectPayment";
  const audience = sub.owner.type === "institution" ? "institution" : "individual";
  const choices = plans.filter((p) => p.audience === audience && p.is_active && p.id !== sub.plan.id);

  async function submit() {
    if (needsReason && reason.trim().length < 3) {
      setError(o.common.reasonRequired);
      return;
    }
    setError(null);
    setPending(true);
    try {
      switch (action) {
        case "suspend":
        case "activate":
        case "cancel":
          await billingApi.subscriptionAction(sub.id, action, reason.trim());
          return onDone(b.done[action === "suspend" ? "suspended" : action === "activate" ? "activated" : "cancelled"]);
        case "approvePayment":
          await billingApi.approvePayment(sub.pending_payment!.id);
          return onDone(u.admin.done.approved);
        case "rejectPayment":
          await billingApi.rejectPayment(sub.pending_payment!.id, reason.trim());
          return onDone(u.admin.done.rejected);
        case "grantTrial":
          await billingApi.subscriptionAction(sub.id, "grant-trial", reason.trim());
          return onDone(u.admin.done.trialGranted);
        case "endTrial":
          await billingApi.subscriptionAction(sub.id, "end-trial", reason.trim());
          return onDone(u.admin.done.trialEnded);
        case "changePlan":
          await billingApi.changePlan(sub.id, plan);
          return onDone(b.done.planChanged);
        case "recordPayment":
          await billingApi.createPayment({
            subscription: sub.id,
            provider: pay.provider,
            status: pay.status,
            reference: pay.reference.trim(),
            note: pay.note.trim(),
            ...(pay.amount.trim() ? { amount: pay.amount.trim() } : {}),
          });
          return onDone(b.done.paymentRecorded);
      }
    } catch (e) {
      setError(errorText(e, o.common.loadError));
      setPending(false);
    }
  }

  const common = {
    error,
    pending,
    onClose,
    onSubmit: submit,
    subtitle: sub.owner.email || undefined,
    cancelLabel: o.common.cancel,
    pendingLabel: o.common.saving,
    confirmLabel: o.common.confirm,
  };

  if (action === "changePlan") {
    return (
      <Dialog {...common} title={d.changePlanTitle(owner)} confirmDisabled={!plan}>
        <Select label={d.newPlan} value={plan} onChange={(e) => setPlan(e.target.value)} required>
          <option value="">{o.common.choose}</option>
          {choices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({formatPrice(p, locale, { ...o.common, interval: b.interval })})
            </option>
          ))}
        </Select>
      </Dialog>
    );
  }
  if (action === "recordPayment") {
    return (
      <Dialog {...common} title={d.paymentTitle(owner)} confirmLabel={o.common.save}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={`${b.payment.amount} (${sub.plan.currency})`}
            hint={sub.plan.price !== null ? b.payment.amountHint : undefined}
            inputMode="decimal"
            value={pay.amount}
            onChange={(e) => setPay({ ...pay, amount: e.target.value })}
            required={sub.plan.price === null}
            dir="ltr"
          />
          <Select label={b.payment.method} value={pay.provider} onChange={(e) => setPay({ ...pay, provider: e.target.value as Provider })}>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {b.provider[p]}
              </option>
            ))}
          </Select>
          <Select label={b.payment.status} value={pay.status} onChange={(e) => setPay({ ...pay, status: e.target.value as PayStatus })}>
            {PAY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {b.payStatus[s]}
              </option>
            ))}
          </Select>
          <Field label={b.payment.reference} value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} dir="ltr" />
        </div>
        <TextArea label={o.common.note} value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
      </Dialog>
    );
  }
  if (action === "approvePayment" || action === "rejectPayment") {
    const p = sub.pending_payment!;
    const approve = action === "approvePayment";
    return (
      <Dialog
        {...common}
        title={approve ? u.admin.approveTitle(owner) : u.admin.rejectTitle(owner)}
        body={approve ? u.admin.approveBody : u.admin.rejectBody}
        danger={!approve}
      >
        <dl className="grid grid-cols-3 gap-3 rounded-lg border border-line bg-surface p-3 text-sm">
          <div>
            <dt className="text-xs text-muted">{u.admin.amount}</dt>
            <dd className="font-semibold tabular-nums">{formatMoney(p.amount, p.currency, locale)}</dd>
            <dd className="text-xs text-muted">{u.admin.periods[sub.billing_period]}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{u.admin.method}</dt>
            <dd>{b.provider[p.provider]}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{u.admin.reference}</dt>
            <dd dir="ltr" className="break-all">{p.reference || o.common.none}</dd>
          </div>
        </dl>
        {!approve && (
          <TextArea label={o.common.reason} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
        )}
      </Dialog>
    );
  }
  if (action === "grantTrial" || action === "endTrial") {
    const grant = action === "grantTrial";
    return (
      <Dialog
        {...common}
        title={grant ? u.admin.grantTrialTitle(owner) : u.admin.endTrialTitle(owner)}
        body={grant ? u.admin.grantTrialBody : u.admin.endTrialBody}
        danger={!grant}
      >
        <TextArea label={o.common.reasonOptional} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Dialog>
    );
  }
  const title = { suspend: d.suspendTitle, activate: d.activateTitle, cancel: d.cancelTitle }[action](owner);
  const body = { suspend: d.suspendBody, activate: undefined, cancel: d.cancelBody }[action];
  return (
    <Dialog {...common} title={title} body={body} danger={needsReason}>
      <TextArea
        label={needsReason ? o.common.reason : o.common.reasonOptional}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        required={needsReason}
        autoFocus
      />
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- plans */

function PlansView({ o, locale, plans, onChanged }: { o: OrgText; locale: string; plans: Plan[]; onChanged: (m: string) => void }) {
  const b = o.billing;
  const [editing, setEditing] = useState<Plan | "new" | null>(null);
  const [deleting, setDeleting] = useState<Plan | null>(null);

  return (
    <>
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}>{b.plans.add}</Button>
      </div>
      <Card className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[b.plans.name, b.cols.audience, b.cols.price, b.cols.limits, b.cols.subscribers, o.common.actions].map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id} className="border-b border-line-soft align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">{p.name}</p>
                  {!p.is_active && <Badge tone="gray">{b.plans.inactive}</Badge>}
                </td>
                <td className="px-4 py-3">
                  <p>{b.audience[p.audience]}</p>
                  <p className="text-xs text-muted">{b.segment[p.segment]}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {p.price !== null && (p.audience === "institution" || p.yearly_price) ? (
                    <>
                      <p>
                        {formatMoney(p.price, p.currency, locale)} {uniText(locale).plan.perMonth}
                      </p>
                      {p.yearly_price && (
                        <p>
                          {formatMoney(p.yearly_price, p.currency, locale)} {uniText(locale).plan.perYear}
                        </p>
                      )}
                      {p.trial_enabled && <Badge tone="blue">{uniText(locale).admin.plan.trialBadge}</Badge>}
                    </>
                  ) : (
                    formatPrice(p, locale, { ...o.common, interval: b.interval })
                  )}
                </td>
                <td className="px-4 py-3">
                  <ul className="space-y-0.5 text-xs">
                    {LIMIT_KEYS.filter((k) => k in p.limits).map((k) => (
                      <li key={k}>
                        <span className="text-muted">{b.limits[k]}:</span> {p.limits[k] ?? o.common.unlimited}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-4 py-3 tabular-nums">{p.subscribers_count}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                    {b.plans.edit}
                  </Button>{" "}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={p.subscribers_count > 0}
                    title={p.subscribers_count > 0 ? b.plans.deleteBlocked : undefined}
                    onClick={() => setDeleting(p)}
                  >
                    {b.plans.delete}
                  </Button>
                </td>
              </tr>
            ))}
            {plans.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  {b.empty.plans}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {editing && (
        <PlanDialog
          plan={editing === "new" ? null : editing}
          o={o}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onChanged(b.done.planSaved);
          }}
        />
      )}
      {deleting && (
        <DeletePlanDialog
          plan={deleting}
          o={o}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null);
            onChanged(b.done.planDeleted);
          }}
        />
      )}
    </>
  );
}

function PlanDialog({ plan, o, onClose, onDone }: { plan: Plan | null; o: OrgText; onClose: () => void; onDone: () => void }) {
  const b = o.billing;
  const p = b.plans;
  const { locale } = useLocale();
  const up = uniText(locale).admin.plan;
  const [form, setForm] = useState({
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    audience: plan?.audience ?? "individual",
    segment: plan?.segment ?? "academic",
    price: plan ? (plan.price ?? "") : "0",
    currency: plan?.currency ?? "USD",
    interval: plan?.interval ?? "month",
    is_active: plan?.is_active ?? true,
    yearly_price: plan?.yearly_price ?? "",
    trial_enabled: plan?.trial_enabled ?? false,
  });
  const uni = form.audience === "institution";
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(LIMIT_KEYS.map((k) => [k, plan?.limits[k] == null ? "" : String(plan.limits[k])])),
  );
  const [features, setFeatures] = useState<Record<string, boolean>>(() => ({
    ...Object.fromEntries(FEATURE_KEYS.map((k) => [k, false])),
    ...(plan?.features ?? {}),
  }));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const audienceLocked = !!plan && plan.subscribers_count > 0;
  // Any monthly plan can also be sold yearly (usually cheaper); the free trial is for universities only.
  const offersYearly = uni || form.interval === "month";

  async function submit() {
    const body: PlanInput = {
      name: form.name.trim(),
      description: form.description.trim(),
      audience: form.audience,
      segment: form.segment,
      price: form.price.trim() === "" ? null : form.price.trim(),
      yearly_price: offersYearly && form.yearly_price.trim() !== "" ? form.yearly_price.trim() : null,
      trial_enabled: uni && form.trial_enabled,
      currency: form.currency.trim().toUpperCase(),
      interval: form.interval,
      limits: Object.fromEntries(LIMIT_KEYS.map((k) => [k, limits[k].trim() === "" ? null : Number(limits[k])])),
      features,
      is_active: form.is_active,
    };
    setError(null);
    setPending(true);
    try {
      if (plan) await billingApi.updatePlan(plan.id, audienceLocked ? { ...body, audience: undefined } : body);
      else await billingApi.createPlan(body);
      onDone();
    } catch (e) {
      setError(errorText(e, o.common.loadError));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={plan ? b.dialog.planEditTitle(plan.name) : b.dialog.planAddTitle}
      error={error}
      pending={pending}
      wide
      confirmLabel={o.common.save}
      cancelLabel={o.common.cancel}
      pendingLabel={o.common.saving}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={p.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
        <Select
          label={p.audience}
          value={form.audience}
          disabled={audienceLocked}
          hint={audienceLocked ? p.audienceLocked : undefined}
          onChange={(e) => setForm({ ...form, audience: e.target.value as Plan["audience"] })}
        >
          <option value="individual">{b.audience.individual}</option>
          <option value="institution">{b.audience.institution}</option>
        </Select>
        <Select
          label={p.segment}
          hint={p.segmentHint}
          value={form.segment}
          onChange={(e) => setForm({ ...form, segment: e.target.value as Plan["segment"] })}
        >
          <option value="academic">{b.segment.academic}</option>
          <option value="industry">{b.segment.industry}</option>
        </Select>
        <Field
          label={uni ? up.monthlyPrice : p.price}
          hint={uni ? up.noFree : p.priceHint}
          inputMode="decimal"
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
          dir="ltr"
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label={p.currency} value={form.currency} maxLength={3} onChange={(e) => setForm({ ...form, currency: e.target.value })} dir="ltr" />
          <Select label={p.interval} value={form.interval} onChange={(e) => setForm({ ...form, interval: e.target.value as Plan["interval"] })}>
            <option value="month">{p.monthly}</option>
            <option value="year">{p.yearly}</option>
          </Select>
        </div>
      </div>
      {offersYearly && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={up.yearlyPrice}
            hint={up.yearlyHint}
            inputMode="decimal"
            value={form.yearly_price}
            onChange={(e) => setForm({ ...form, yearly_price: e.target.value })}
            dir="ltr"
          />
          {uni && (
            <label className="flex items-start gap-2.5 pt-7 text-sm">
              <input
                type="checkbox"
                checked={form.trial_enabled}
                onChange={(e) => setForm({ ...form, trial_enabled: e.target.checked })}
                className="mt-0.5 size-4 accent-primary-hover"
              />
              <span>
                <span className="font-medium">{up.trial}</span>
                <span className="block text-xs text-muted">{up.trialHint}</span>
              </span>
            </label>
          )}
        </div>
      )}
      <TextArea label={p.description} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />

      <fieldset>
        <legend className="text-sm font-medium text-primary">{p.limitsTitle}</legend>
        <p className="text-xs text-muted">{p.limitsHint}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {LIMIT_KEYS.map((k) => (
            <Field
              key={k}
              label={b.limits[k]}
              type="number"
              min={0}
              step={1}
              placeholder={o.common.unlimited}
              value={limits[k]}
              onChange={(e) => setLimits({ ...limits, [k]: e.target.value })}
            />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium text-primary">{p.featuresTitle}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {Object.keys(features).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={features[k]}
                onChange={(e) => setFeatures({ ...features, [k]: e.target.checked })}
                className="size-4 accent-[var(--color-accent)]"
              />
              {b.features[k as keyof typeof b.features] ?? k}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.is_active}
          onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
          className="size-4 accent-[var(--color-accent)]"
        />
        {p.active}
      </label>
    </Dialog>
  );
}

function DeletePlanDialog({ plan, o, onClose, onDone }: { plan: Plan; o: OrgText; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      title={o.billing.dialog.planDeleteTitle(plan.name)}
      body={o.billing.dialog.planDeleteBody}
      danger
      error={error}
      pending={pending}
      confirmLabel={o.billing.plans.delete}
      cancelLabel={o.common.cancel}
      pendingLabel={o.common.saving}
      onClose={onClose}
      onSubmit={async () => {
        setPending(true);
        try {
          await billingApi.deletePlan(plan.id);
          onDone();
        } catch (e) {
          setError(errorText(e, o.common.loadError));
          setPending(false);
        }
      }}
    />
  );
}

/* ----------------------------------------------------------------------- payments */

function PaymentsView({ o, locale, version, onChanged }: { o: OrgText; locale: string; version: number; onChanged: (m: string) => void }) {
  const b = o.billing;
  const [filters, setFilters] = useState({ status: "", provider: "", search: "", page: 1 });
  const [rows, setRows] = useState<Payment[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Payment | null>(null);
  const [verifying, setVerifying] = useState<{ payment: Payment; approve: boolean } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    billingApi
      .payments({ ...filters, search: filters.search.trim(), page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)))
      .finally(() => setLoading(false));
  }, [filters, o.common.loadError]);

  useEffect(() => {
    const id = setTimeout(load, filters.search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, filters.search, version]);

  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <PaymentMethodsPanel locale={locale} onChanged={onChanged} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={o.common.search} value={filters.search} placeholder={b.cols.reference} onChange={(e) => set({ search: e.target.value })} />
        <Select label={b.cols.status} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">{b.allStatuses}</option>
          {PAY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {b.payStatus[s]}
            </option>
          ))}
        </Select>
        <Select label={b.cols.method} value={filters.provider} onChange={(e) => set({ provider: e.target.value })}>
          <option value="">{b.allProviders}</option>
          {PROVIDERS.map((p) => (
            <option key={p} value={p}>
              {b.provider[p]}
            </option>
          ))}
        </Select>
      </div>
      <div className="mt-3">
        <ErrorNote message={error} />
      </div>

      <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[b.cols.date, b.cols.owner, b.cols.amount, b.cols.method, b.cols.reference, b.cols.status, o.common.actions].map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-line-soft align-top last:border-0">
                <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(p.created_at))}</td>
                <td className="px-4 py-3">
                  <p className="font-medium">{p.subscription_label.owner}</p>
                  <p className="text-xs text-muted">{p.subscription_label.plan}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatMoney(p.amount, p.currency, locale)}</td>
                <td className="px-4 py-3">
                  {b.provider[p.provider] ?? p.provider}
                  {p.gateway && <p className="text-xs text-muted">{CHECKOUT_TEXT[locale as keyof typeof CHECKOUT_TEXT].admin.online} · {p.payer_account}</p>}
                </td>
                <td className="px-4 py-3" dir="ltr">
                  {(p.gateway ? p.merchant_reference : p.reference || p.merchant_reference) || o.common.none}
                  {!p.gateway && p.reference && p.merchant_reference && <p className="text-xs text-muted">{p.merchant_reference}</p>}
                  {p.gateway_transaction_id && (
                    <p className="text-xs text-muted">
                      {CHECKOUT_TEXT[locale as keyof typeof CHECKOUT_TEXT].admin.tx}: {p.gateway_transaction_id}
                    </p>
                  )}
                  {p.failure_reason && <p className="mt-1 max-w-[14rem] text-xs text-red-700" dir="auto">{p.failure_reason}</p>}
                  {p.note && <p className="mt-1 max-w-[14rem] text-xs text-muted" dir="auto">{p.note}</p>}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={PAY_TONE[p.status]}>{b.payStatus[p.status]}</Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {p.status === "pending" && p.gateway && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          billingApi
                            .checkPayment(p.id)
                            .then((r) => onChanged(b.payStatus[r.status]))
                            .catch((e) => setError(errorText(e, o.common.loadError)))
                        }
                      >
                        {CHECKOUT_TEXT[locale as keyof typeof CHECKOUT_TEXT].admin.check}
                      </Button>
                    )}
                    {p.status === "pending" && !p.gateway && (
                      <>
                        <Button size="sm" onClick={() => setVerifying({ payment: p, approve: true })}>
                          {uniText(locale).admin.approve}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setVerifying({ payment: p, approve: false })}>
                          {uniText(locale).admin.reject}
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                      {b.actions.setStatus}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  {b.empty.payments}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={filters.page} count={count} pageSize={PAGE_SIZE} onPage={(page) => set({ page })} labels={o.common} />

      {verifying && (
        <VerifyPaymentDialog
          {...verifying}
          o={o}
          locale={locale}
          onClose={() => setVerifying(null)}
          onDone={(m) => {
            setVerifying(null);
            onChanged(m);
          }}
        />
      )}
      {editing && (
        <PaymentStatusDialog
          payment={editing}
          o={o}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onChanged(b.done.paymentUpdated);
          }}
        />
      )}
    </>
  );
}

function PaymentStatusDialog({ payment, o, onClose, onDone }: { payment: Payment; o: OrgText; onClose: () => void; onDone: () => void }) {
  const b = o.billing;
  const options = PAY_STATUSES.filter((s) => s !== payment.status);
  const [status, setStatus] = useState<PayStatus>(options[0]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      title={b.dialog.payStatusTitle(payment.subscription_label.owner)}
      subtitle={payment.reference || undefined}
      error={error}
      pending={pending}
      confirmLabel={o.common.save}
      cancelLabel={o.common.cancel}
      pendingLabel={o.common.saving}
      onClose={onClose}
      onSubmit={async () => {
        setPending(true);
        try {
          await billingApi.setPaymentStatus(payment.id, status, note.trim());
          onDone();
        } catch (e) {
          setError(errorText(e, o.common.loadError));
          setPending(false);
        }
      }}
    >
      <Select label={b.payment.newStatus} value={status} onChange={(e) => setStatus(e.target.value as PayStatus)}>
        {options.map((s) => (
          <option key={s} value={s}>
            {b.payStatus[s]}
          </option>
        ))}
      </Select>
      <TextArea label={o.common.note} value={note} onChange={(e) => setNote(e.target.value)} />
    </Dialog>
  );
}

function VerifyPaymentDialog({
  payment,
  approve,
  o,
  locale,
  onClose,
  onDone,
}: {
  payment: Payment;
  approve: boolean;
  o: OrgText;
  locale: string;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const u = uniText(locale).admin;
  const owner = payment.subscription_label.owner;
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      title={approve ? u.approveTitle(owner) : u.rejectTitle(owner)}
      subtitle={`${formatMoney(payment.amount, payment.currency, locale)} · ${o.billing.provider[payment.provider]} · ${payment.reference || o.common.none}`}
      body={approve ? u.approveBody : u.rejectBody}
      danger={!approve}
      error={error}
      pending={pending}
      confirmLabel={approve ? u.approve : u.reject}
      cancelLabel={o.common.cancel}
      pendingLabel={o.common.saving}
      onClose={onClose}
      onSubmit={async () => {
        if (!approve && reason.trim().length < 3) return setError(o.common.reasonRequired);
        setPending(true);
        try {
          if (approve) await billingApi.approvePayment(payment.id);
          else await billingApi.rejectPayment(payment.id, reason.trim());
          onDone(approve ? u.done.approved : u.done.rejected);
        } catch (e) {
          setError(errorText(e, o.common.loadError));
          setPending(false);
        }
      }}
    >
      {!approve && <TextArea label={o.common.reason} value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />}
    </Dialog>
  );
}

/** Super Admin: which checkout methods people may use, and whether WaafiPay is connected. */
function PaymentMethodsPanel({ locale, onChanged }: { locale: string; onChanged: (m: string) => void }) {
  const t = CHECKOUT_TEXT[(locale in CHECKOUT_TEXT ? locale : "en") as keyof typeof CHECKOUT_TEXT];
  const [data, setData] = useState<PaymentMethodsAdmin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    billingApi.paymentMethods().then(setData).catch((e) => setError(errorText(e, t.errors.generic)));
  }, [t.errors.generic]);

  if (!data) return error ? <ErrorNote message={error} /> : null;

  const toggle = async (key: string) => {
    const disabled = data.methods.filter((m) => (m.key === key ? m.enabled : !m.enabled)).map((m) => m.key);
    setSaving(true);
    try {
      setData(await billingApi.setPaymentMethods(disabled));
      onChanged(t.admin.saved);
    } catch (e) {
      setError(errorText(e, t.errors.generic));
    } finally {
      setSaving(false);
    }
  };

  const g = data.gateway;
  return (
    <Card className="mb-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg">{t.admin.title}</h2>
          <p className="mt-0.5 text-sm text-muted">{t.admin.subtitle}</p>
        </div>
        <div className="text-sm">
          <Badge tone={g.configured ? "green" : "amber"}>{g.configured ? t.admin.configured(g.environment) : t.admin.gateway}</Badge>
          {g.configured && <Badge tone={g.webhooks ? "green" : "amber"}>{g.webhooks ? t.admin.webhooks : t.admin.noWebhooks}</Badge>}
        </div>
      </div>
      {!g.configured && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.admin.notConfigured}</p>}
      <p className="mt-3 text-xs text-muted">
        {t.admin.webhookUrl}: <span dir="ltr" className="font-mono">{g.webhook_url}</span>
      </p>
      <ErrorNote message={error} />
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {data.methods.map((m) => (
          <li key={m.key} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{t.method[m.key].name}</span>
              {m.reason === "not_configured" && <span className="block text-xs text-amber-800">{t.admin.needsGateway}</span>}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={m.enabled}
              aria-label={t.method[m.key].name}
              disabled={saving}
              onClick={() => toggle(m.key)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${m.enabled ? "bg-accent" : "bg-line"}`}
            >
              <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[inset-inline-start] ${m.enabled ? "start-[22px]" : "start-0.5"}`} />
              <span className="sr-only">{m.enabled ? t.admin.on : t.admin.off}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
