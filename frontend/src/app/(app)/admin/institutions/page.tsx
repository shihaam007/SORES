"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, INST_TONE, Notice, Pager, SUB_TONE, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import {
  billingApi,
  formatPrice,
  formatSubPrice,
  institutionsApi,
  type Institution,
  type InstitutionStatus,
  type Plan,
  type SubStatus,
} from "@/lib/admin-org-api";
import { ORG_TEXT, type OrgText } from "@/lib/admin-org-text";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { uniText } from "@/lib/uni-text";

type Kind = "add" | "approve" | "reject" | "addAdmin" | "subscribe" | "suspendSub" | "activateSub" | "suspend" | "activate";

function actionsFor(inst: Institution): Kind[] {
  if (inst.status === "suspended") return ["activate"];
  if (inst.status === "rejected") return ["approve"];
  const list: Kind[] = inst.status === "pending" ? ["approve", "reject"] : ["addAdmin"];
  const sub = inst.subscription;
  if (!sub) list.push("subscribe");
  else if (sub.status === "active" || sub.status === "trial") list.push("suspendSub");
  else if (sub.status === "suspended") list.push("activateSub");
  list.push("suspend");
  return list;
}

export default function AdminInstitutionsPage() {
  const { locale } = useLocale();
  const o = ORG_TEXT[locale];
  const it = o.inst;

  const [status, setStatus] = useState<InstitutionStatus | "">("");
  const [search, setSearch] = useState("");
  const [subStatus, setSubStatus] = useState<SubStatus | "">("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Institution[]>([]);
  const [count, setCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: Kind; inst?: Institution } | null>(null);
  const [tempPassword, setTempPassword] = useState<{ email: string; password: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      institutionsApi.list({ status, search: search.trim(), subscription_status: subStatus, page, page_size: PAGE_SIZE }),
      institutionsApi.list({ status: "pending", page_size: 1 }),
    ])
      .then(([list, pending]) => {
        setRows(list.results);
        setCount(list.count);
        setPendingCount(pending.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)))
      .finally(() => setLoading(false));
  }, [status, search, subStatus, page, o.common.loadError]);

  useEffect(() => {
    const id = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, search]);

  useEffect(() => {
    billingApi
      .plans({ audience: "institution", is_active: true })
      .then((d) => setPlans(d.results))
      .catch(() => setPlans([]));
  }, []);

  const statusTabs: { value: InstitutionStatus | ""; label: string }[] = [
    { value: "", label: it.all },
    { value: "pending", label: it.status.pending },
    { value: "approved", label: it.status.approved },
    { value: "rejected", label: it.status.rejected },
    { value: "suspended", label: it.status.suspended },
  ];
  const u = uniText(locale);
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-[32px] leading-tight">{it.title}</h1>
        <Button onClick={() => setDialog({ kind: "add" })}>{it.add}</Button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div role="tablist" className="flex flex-wrap gap-2">
          {statusTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                status === tab.value ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-soft"
              }`}
            >
              {tab.label}
              {tab.value === "pending" && pendingCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <Field
              label={o.common.search}
              value={search}
              placeholder={it.searchPlaceholder}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="w-48">
            <Select
              label={it.subscriptionFilter}
              value={subStatus}
              onChange={(e) => {
                setSubStatus(e.target.value as SubStatus | "");
                setPage(1);
              }}
            >
              <option value="">{it.anySubscription}</option>
              {(Object.keys(o.billing.subStatus) as SubStatus[]).map((s) => (
                <option key={s} value={s}>
                  {o.billing.subStatus[s]}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3" aria-live="polite">
        <ErrorNote message={error} />
        <Notice message={notice} />
      </div>

      <p className="mt-6 text-sm text-muted">{it.count(count)}</p>
      <Card className={`mt-2 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[it.cols.university, it.cols.status, it.cols.students, it.cols.lecturers, it.cols.admins, it.cols.subscription, it.cols.requested, o.common.actions].map(
                (h) => (
                  <th key={h} className="px-4 py-3 text-start font-medium">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((inst) => (
              <tr key={inst.id} className="border-b border-line-soft align-top last:border-0">
                <td className="px-4 py-3">
                  <p className="font-medium">
                    {inst.name}
                    {inst.kind === "organization" && (
                      <span className="ms-2 align-middle">
                        <Badge tone="blue">{KINDS_TEXT[locale].admin.orgNav}</Badge>
                      </span>
                    )}
                  </p>
                  {(inst.domain || inst.contact_email) && (
                    <p className="text-xs text-muted" dir="ltr">
                      {[inst.domain, inst.contact_email].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {(inst.contact_name || inst.city || inst.country || inst.contact_phone) && (
                    <p className="mt-1 text-xs text-muted">
                      {inst.contact_name && (
                        <>
                          {u.admin.inst.admin}: {inst.contact_name}
                        </>
                      )}
                      {(inst.city || inst.country) && <> · {[inst.city, inst.country].filter(Boolean).join(", ")}</>}
                      {inst.contact_phone && (
                        <>
                          {" · "}
                          <span dir="ltr">{inst.contact_phone}</span>
                        </>
                      )}
                    </p>
                  )}
                  {inst.status === "pending" && inst.message && (
                    <p className="mt-1 max-w-xs text-xs">
                      <span className="text-muted">{it.message}:</span> {inst.message}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={INST_TONE[inst.status]}>{it.status[inst.status]}</Badge>
                  {inst.status === "rejected" && inst.rejection_reason && (
                    <p className="mt-1 max-w-[14rem] text-xs text-muted">{inst.rejection_reason}</p>
                  )}
                  {inst.status === "suspended" && inst.suspension_reason && (
                    <p className="mt-1 max-w-[14rem] text-xs text-muted">{inst.suspension_reason}</p>
                  )}
                </td>
                <td className="px-4 py-3 tabular-nums">{inst.students_count}</td>
                <td className="px-4 py-3 tabular-nums">{inst.lecturers_count}</td>
                <td className="px-4 py-3 tabular-nums">{inst.admins_count}</td>
                <td className="px-4 py-3">
                  {inst.subscription ? (
                    <>
                      <p>
                        {inst.subscription.plan.name}{" "}
                        <span className="text-xs text-muted">
                          ({formatSubPrice(inst.subscription.plan, inst.subscription.billing_period, locale, { ...o.common, interval: o.billing.interval })})
                        </span>
                      </p>
                      <Badge tone={SUB_TONE[inst.subscription.status]}>{o.billing.subStatus[inst.subscription.status]}</Badge>
                      <p className="mt-1 whitespace-nowrap text-xs text-muted">
                        {u.admin.periods[inst.subscription.billing_period]}
                        {inst.subscription.status === "trial" && inst.subscription.trial_ends_at
                          ? ` · ${u.admin.trialEnds}: ${fmt.format(new Date(inst.subscription.trial_ends_at))}`
                          : inst.subscription.current_period_end
                            ? ` · ${u.admin.ends}: ${fmt.format(new Date(inst.subscription.current_period_end))}`
                            : ""}
                      </p>
                      {inst.subscription.pending_payment && (
                        <p className="mt-1">
                          <Badge tone="amber">{u.admin.toVerify}</Badge>
                        </p>
                      )}
                      {inst.trial_used && <p className="mt-1 text-xs text-muted">{u.admin.inst.trialUsed}</p>}
                    </>
                  ) : (
                    <span className="text-muted">{it.noSubscription}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(inst.created_at))}</td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`${o.common.actions}: ${inst.name}`}
                    value=""
                    onChange={(e) => e.target.value && setDialog({ kind: e.target.value as Kind, inst })}
                    className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
                  >
                    <option value="">{o.common.choose}</option>
                    {actionsFor(inst).map((k) => (
                      <option key={k} value={k}>
                        {k === "suspend" ? u.admin.inst.suspend : k === "activate" ? u.admin.inst.activate : it.actions[k as Exclude<Kind, "add" | "suspend" | "activate">]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-muted">
                  {it.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={o.common} />

      {dialog && (
        <InstitutionDialog
          key={`${dialog.kind}-${dialog.inst?.id ?? "new"}`}
          kind={dialog.kind}
          inst={dialog.inst}
          plans={plans}
          o={o}
          locale={locale}
          onClose={() => setDialog(null)}
          onDone={(message, password) => {
            setDialog(null);
            setNotice(message);
            if (password) setTempPassword(password);
            load();
          }}
        />
      )}

      {tempPassword && <TempPasswordDialog o={o} {...tempPassword} onClose={() => setTempPassword(null)} />}
    </div>
  );
}

function InstitutionDialog({
  kind,
  inst,
  plans,
  o,
  locale,
  onClose,
  onDone,
}: {
  kind: Kind;
  inst?: Institution;
  plans: Plan[];
  o: OrgText;
  locale: string;
  onClose: () => void;
  onDone: (message: string, password?: { email: string; password: string }) => void;
}) {
  const it = o.inst;
  const [form, setForm] = useState({
    name: "",
    domain: "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    plan: "",
    reason: "",
    email: "",
    full_name: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const name = inst?.name ?? "";
  const u = uniText(locale);
  const needsReason = kind === "reject" || kind === "suspendSub" || kind === "suspend";
  const planOptions = (
    <>
      {plans.map((p) => (
        <option key={p.id} value={kind === "subscribe" ? p.id : p.slug}>
          {p.name} ({formatPrice(p, locale, { ...o.common, interval: o.billing.interval })})
        </option>
      ))}
    </>
  );

  async function submit() {
    if (needsReason && form.reason.trim().length < 3) {
      setError(o.common.reasonRequired);
      return;
    }
    setError(null);
    setPending(true);
    try {
      switch (kind) {
        case "add":
          await institutionsApi.create({
            name: form.name,
            domain: form.domain,
            contact_name: form.contact_name,
            contact_email: form.contact_email,
            contact_phone: form.contact_phone,
            ...(form.plan ? { plan: form.plan } : {}),
          });
          return onDone(it.done.added);
        case "approve":
          await institutionsApi.approve(inst!.id, form.plan || null);
          return onDone(it.done.approved);
        case "reject":
          await institutionsApi.reject(inst!.id, form.reason.trim());
          return onDone(it.done.rejected);
        case "addAdmin": {
          const res = await institutionsApi.addAdmin(inst!.id, form.email.trim(), form.full_name.trim());
          return onDone(
            it.done.admin,
            res.temporary_password ? { email: res.user.email, password: res.temporary_password } : undefined,
          );
        }
        case "subscribe":
          await billingApi.createSubscription("institution", inst!.id, form.plan);
          return onDone(it.done.subscribed);
        case "suspendSub":
          await institutionsApi.suspendSubscription(inst!.id, form.reason.trim());
          return onDone(it.done.suspended);
        case "activateSub":
          await institutionsApi.activateSubscription(inst!.id, form.reason.trim());
          return onDone(it.done.activated);
        case "suspend":
          await institutionsApi.suspend(inst!.id, form.reason.trim());
          return onDone(u.admin.done.instSuspended);
        case "activate":
          await institutionsApi.activate(inst!.id);
          return onDone(u.admin.done.instActivated);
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
    cancelLabel: o.common.cancel,
    pendingLabel: o.common.saving,
    confirmLabel: o.common.confirm,
    subtitle: inst?.contact_email || inst?.domain || undefined,
  };

  switch (kind) {
    case "add":
      return (
        <Dialog {...common} title={it.dialog.addTitle} body={it.dialog.addBody} confirmLabel={o.common.save} wide>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={it.form.name} value={form.name} onChange={set("name")} required autoFocus />
            <Field label={it.form.domain} hint={it.form.domainHint} value={form.domain} onChange={set("domain")} dir="ltr" />
            <Field label={it.form.contactName} value={form.contact_name} onChange={set("contact_name")} />
            <Field label={it.form.contactEmail} type="email" value={form.contact_email} onChange={set("contact_email")} dir="ltr" />
            <Field label={it.form.contactPhone} value={form.contact_phone} onChange={set("contact_phone")} dir="ltr" />
            <Select label={it.form.plan} value={form.plan} onChange={set("plan")}>
              <option value="">{it.form.noPlan}</option>
              {planOptions}
            </Select>
          </div>
        </Dialog>
      );
    case "approve":
      return (
        <Dialog {...common} title={it.dialog.approveTitle(name)} body={it.dialog.approveBody}>
          <Select label={it.form.plan} value={form.plan} onChange={set("plan")}>
            <option value="">{it.form.noPlan}</option>
            {planOptions}
          </Select>
        </Dialog>
      );
    case "reject":
      return (
        <Dialog {...common} title={it.dialog.rejectTitle(name)} body={it.dialog.rejectBody} danger>
          <TextArea label={o.common.reason} value={form.reason} onChange={set("reason")} required autoFocus />
        </Dialog>
      );
    case "addAdmin":
      return (
        <Dialog {...common} title={it.dialog.adminTitle(name)} body={it.dialog.adminBody} confirmLabel={o.common.save}>
          <Field label={it.form.adminEmail} type="email" value={form.email} onChange={set("email")} required dir="ltr" autoFocus />
          <Field label={it.form.adminName} value={form.full_name} onChange={set("full_name")} />
        </Dialog>
      );
    case "subscribe":
      return (
        <Dialog {...common} title={it.dialog.subscribeTitle(name)} confirmDisabled={!form.plan}>
          <Select label={it.form.plan} value={form.plan} onChange={set("plan")} required>
            <option value="">{o.common.choose}</option>
            {planOptions}
          </Select>
        </Dialog>
      );
    case "suspendSub":
      return (
        <Dialog {...common} title={it.dialog.suspendSubTitle(name)} body={it.dialog.suspendSubBody} danger>
          <TextArea label={o.common.reason} value={form.reason} onChange={set("reason")} required autoFocus />
        </Dialog>
      );
    case "activateSub":
      return (
        <Dialog {...common} title={it.dialog.activateSubTitle(name)}>
          <TextArea label={o.common.reasonOptional} value={form.reason} onChange={set("reason")} />
        </Dialog>
      );
    case "suspend":
      return (
        <Dialog {...common} title={u.admin.inst.suspendTitle(name)} body={u.admin.inst.suspendBody} danger>
          <TextArea label={o.common.reason} value={form.reason} onChange={set("reason")} required autoFocus />
        </Dialog>
      );
    case "activate":
      return <Dialog {...common} title={u.admin.inst.activateTitle(name)} body={inst?.suspension_reason || undefined} />;
  }
}

function TempPasswordDialog({ o, email, password, onClose }: { o: OrgText; email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      title={o.inst.tempPassword.title}
      subtitle={email}
      body={o.inst.tempPassword.body}
      error={null}
      pending={false}
      confirmLabel={o.inst.tempPassword.done}
      cancelLabel={o.common.cancel}
      pendingLabel={o.common.saving}
      onSubmit={onClose}
      onClose={onClose}
    >
      <div className="flex items-center gap-2">
        <code dir="ltr" className="flex-1 select-all rounded-lg border border-line bg-soft px-3 py-2.5 font-mono text-base">
          {password}
        </code>
        <Button
          variant="outline"
          onClick={() => navigator.clipboard.writeText(password).then(() => setCopied(true))}
        >
          {copied ? o.common.copied : o.common.copy}
        </Button>
      </div>
    </Dialog>
  );
}
