"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Badge, Dialog, Field, Notice, PAY_TONE, Pager, SUB_TONE, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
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
  type BillingSummary,
  type PayStatus,
  type Payment,
  type Plan,
  type PlanInput,
  type Provider,
  type SubStatus,
  type Subscription,
} from "@/lib/admin-org-api";
import { ORG_TEXT, type OrgText } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";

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
  const [view, setView] = useState<View>("subscriptions");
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
        { label: b.summary.suspended, value: String(summary.subscriptions.suspended) },
        { label: b.summary.revenue, value: money(summary.revenue_paid, locale) },
        { label: b.summary.pendingPayments, value: String(summary.payments.pending.count) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{b.title}</h1>
      <div className="mt-6">
        <AdminTabs />
      </div>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="border-t-[3px] border-t-accent p-5">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-2xl font-extrabold">{c.value}</p>
          </Card>
        ))}
      </section>

      <div role="tablist" className="mt-8 flex gap-2">
        {(Object.keys(b.views) as View[]).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
              view === v ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-soft"
            }`}
          >
            {b.views[v]}
          </button>
        ))}
      </div>

      <div className="mt-4" aria-live="polite">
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

type SubAction = "suspend" | "activate" | "cancel" | "changePlan" | "recordPayment";

function subActions(s: SubStatus): SubAction[] {
  switch (s) {
    case "active":
      return ["suspend", "cancel", "changePlan", "recordPayment"];
    case "suspended":
      return ["activate", "cancel", "changePlan", "recordPayment"];
    case "expired":
      return ["activate", "cancel", "recordPayment"];
    case "cancelled":
      return [];
  }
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
  const [filters, setFilters] = useState({ status: "", owner_type: "", search: "", page: 1 });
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
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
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
      </div>
      <div className="mt-3">
        <ErrorNote message={error} />
      </div>

      <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[b.cols.owner, b.cols.plan, b.cols.status, b.cols.periodEnd, b.cols.lastPayment, o.common.actions].map((h) => (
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
                  <p className="text-xs text-muted">{formatPrice(s.plan, locale, { ...o.common, interval: b.interval })}</p>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={SUB_TONE[s.status]}>{b.subStatus[s.status]}</Badge>
                  {s.status_reason && s.status !== "active" && <p className="mt-1 max-w-[14rem] text-xs text-muted">{s.status_reason}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {s.current_period_end ? fmt.format(new Date(s.current_period_end)) : o.common.none}
                  {s.period_expired && (
                    <p className="mt-1">
                      <Badge tone="red">{b.expired}</Badge>
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  {s.latest_payment_status ? <Badge tone={PAY_TONE[s.latest_payment_status]}>{b.payStatus[s.latest_payment_status]}</Badge> : o.common.none}
                </td>
                <td className="px-4 py-3">
                  {subActions(s.status).length > 0 && (
                    <select
                      aria-label={`${o.common.actions}: ${s.owner.name}`}
                      value=""
                      onChange={(e) => e.target.value && setDialog({ action: e.target.value as SubAction, sub: s })}
                      className={actionSelect}
                    >
                      <option value="">{o.common.choose}</option>
                      {subActions(s.status).map((a) => (
                        <option key={a} value={a}>
                          {b.actions[a]}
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
  const needsReason = action === "suspend" || action === "cancel";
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
                <td className="px-4 py-3">{b.audience[p.audience]}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatPrice(p, locale, { ...o.common, interval: b.interval })}</td>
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
  const [form, setForm] = useState({
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    audience: plan?.audience ?? "individual",
    price: plan ? (plan.price ?? "") : "0",
    currency: plan?.currency ?? "USD",
    interval: plan?.interval ?? "month",
    is_active: plan?.is_active ?? true,
  });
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

  async function submit() {
    const body: PlanInput = {
      name: form.name.trim(),
      description: form.description.trim(),
      audience: form.audience,
      price: form.price.trim() === "" ? null : form.price.trim(),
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
        <Field
          label={p.price}
          hint={p.priceHint}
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
                <td className="px-4 py-3">{b.provider[p.provider]}</td>
                <td className="px-4 py-3" dir="ltr">
                  {p.reference || o.common.none}
                  {p.note && <p className="mt-1 max-w-[14rem] text-xs text-muted" dir="auto">{p.note}</p>}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={PAY_TONE[p.status]}>{b.payStatus[p.status]}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                    {b.actions.setStatus}
                  </Button>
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
