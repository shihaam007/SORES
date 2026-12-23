"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, INST_TONE, Notice, PAY_TONE, Pager, SUB_TONE, Select, TextArea, errorText, type Tone } from "@/components/admin/AdminKit";
import { RowMenu } from "@/components/admin/RowMenu";
import { CloseIcon } from "@/components/icons";
import { ErrorNote, buttonClass } from "@/components/ui";
import { billingApi, formatMoney, institutionsApi, SUB_STATUSES, type Plan } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { ADMIN_TEXT } from "@/lib/admin-text";
import { userActions } from "@/lib/admin-api";
import { CLIENTS_TEXT } from "@/lib/clients-text";
import { clientsApi, type ClientDetail, type ClientRow, type ClientSegment, type ClientsPage } from "@/lib/clients-api";
import { useLocale } from "@/lib/locale";

const PAGE_SIZE = 20;
const USER_TONE: Record<string, Tone> = { active: "green", deactivated: "gray", suspended: "amber", deleted: "red" };

function money(m: Record<string, string>, locale: string, none = "—") {
  const parts = Object.entries(m).filter(([, v]) => Number(v) > 0);
  return parts.length ? parts.map(([cur, v]) => formatMoney(v, cur, locale)).join(" · ") : none;
}

/** Super Admin → Clients: every individual customer and every university, with all their data. */
export default function ClientsPage() {
  const { locale } = useLocale();
  const ct = CLIENTS_TEXT[locale];
  const o = ORG_TEXT[locale];
  const [kind,setKind] = useState("");
  const [segment, setSegment] = useState<ClientSegment | "">("");
  const [status, setStatus] = useState("");
  const [plan, setPlan] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ClientsPage | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<ClientRow | null>(null);
  const [task, setTask] = useState<{ action: Exclude<RowAction, "view">; row: ClientRow } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    clientsApi
      .list({ kind, segment, status, plan, search: search.trim(), page, page_size: PAGE_SIZE })
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)))
      .finally(() => setLoading(false));
  }, [kind, segment, status, plan, search, page, o.common.loadError]);

  useEffect(() => {
    const id = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, search]);

  useEffect(() => {
    const id = setTimeout(() => {
      billingApi
        .plans()
        .then((d) => setPlans(d.results))
        .catch(() => setPlans([]));
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const s = data?.summary;
  const tiles = s
    ? [
        { label: ct.summary.institutions, value: String(s.institutions) },
        { label: ct.summary.total, value: String(s.total) },
        { label: ct.summary.individuals, value: String(s.individuals) },
        { label: ct.summary.universities, value: String(s.universities) },
        { label: ct.summary.active, value: String(s.active) },
        { label: ct.summary.trial, value: String(s.trial) },
        { label: ct.summary.awaiting, value: String(s.awaiting_payment) },
        { label: ct.summary.revenue, value: money(s.revenue, locale, formatMoney("0", "USD", locale)) },
      ]
    : [];
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{ct.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{ct.subtitle}</p>

      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-line bg-white p-4">
            <p className="text-xs text-muted">{tile.label}</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{tile.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select label={ct.kinds.all} value={kind} onChange={e=>reset(setKind)(e.target.value)}>
            {Object.entries(ct.kinds).map(([key,label])=><option key={key} value={key==="all"?"":key}>{label}</option>)}
          </Select>
          <Select label={ct.typeFilter} value={segment} onChange={(e) => reset(setSegment)(e.target.value as ClientSegment | "")}>
            <option value="">{ct.anyType}</option>
            <option value="academic">{ct.segment.academic}</option>
            <option value="industry">{ct.segment.industry}</option>
          </Select>
          <Select label={ct.filters.status} value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">{ct.filters.anyStatus}</option>
            <option value="none">{ct.filters.noPlan}</option>
            {SUB_STATUSES.map((st) => (
              <option key={st} value={st}>
                {o.billing.subStatus[st]}
              </option>
            ))}
          </Select>
          <Select label={ct.filters.plan} value={plan} onChange={(e) => reset(setPlan)(e.target.value)}>
            <option value="">{ct.filters.anyPlan}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.name}
              </option>
            ))}
          </Select>
          <Field label={o.common.search} value={search} placeholder={ct.filters.searchPlaceholder} onChange={(e) => reset(setSearch)(e.target.value)} />
      </div>

      <div className="mt-4 space-y-2" aria-live="polite">
        <ErrorNote message={error} />
        <Notice message={notice} />
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="border-b border-line bg-surface text-start text-xs uppercase tracking-wide text-muted">
            <tr>
              {[ct.cols.client, ct.cols.contact, ct.cols.plan, ct.started, ct.ends, ct.cols.paid, ""].map((h, i) => (
                <th key={i} className="px-4 py-3 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-60" : ""}>
            {data?.results.map((row) => (
              <ClientTableRow
                key={`${row.kind}-${row.id}`}
                row={row}
                fmt={fmt}
                onAction={(action) => {
                  setNotice(null);
                  if (action === "view") setOpen(row);
                  else setTask({ action, row });
                }}
              />
            ))}
            {data && data.results.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  {ct.empty}
                </td>
              </tr>
            )}
            {!data && loading && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  …
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} count={data?.count ?? 0} pageSize={PAGE_SIZE} onPage={setPage} labels={o.common} />

      {open && <ClientDrawer row={open} onClose={() => setOpen(null)} />}
      {task && (
        <ClientActionDialog
          action={task.action}
          row={task.row}
          onClose={() => setTask(null)}
          onDone={(message) => {
            setTask(null);
            setNotice(message);
            load();
          }}
        />
      )}
    </div>
  );
}

type RowAction = "view" | "edit" | "suspendPlan" | "activatePlan" | "suspendAccount" | "activateAccount" | "delete";

/** Which actions make sense for this client right now. */
function rowActions(row: ClientRow): RowAction[] {
  const uni = row.kind !== "individual";
  const sub = row.subscription;
  const out: RowAction[] = ["view", "edit"];
  if (sub && sub.status === "suspended") out.push("activatePlan");
  else if (sub && sub.status !== "cancelled" && sub.status !== "expired") out.push("suspendPlan");
  if (uni) {
    if (row.account_status === "suspended") out.push("activateAccount");
    else if (row.account_status === "approved" || row.account_status === "pending") out.push("suspendAccount");
  } else {
    out.push(row.account_status === "active" ? "suspendAccount" : "activateAccount");
    out.push("delete");
  }
  return out;
}

function ClientTableRow({ row, fmt, onAction }: { row: ClientRow; fmt: Intl.DateTimeFormat; onAction: (a: RowAction) => void }) {
  const { locale, t } = useLocale();
  const ct = CLIENTS_TEXT[locale];
  const o = ORG_TEXT[locale];
  const sub = row.subscription;
  const uni = row.kind !== "individual";
  const date = (iso: string | null | undefined) => (iso ? fmt.format(new Date(iso)) : "—");
  const ends = sub ? (sub.status === "trial" && sub.trial_ends_at ? sub.trial_ends_at : sub.current_period_end) : null;
  return (
    <tr className="border-b border-line last:border-0 hover:bg-soft/60">
      <td className="px-4 py-3">
        <button type="button" onClick={() => onAction("view")} className="text-start font-medium text-primary hover:text-primary-hover hover:underline">
          {row.name}
        </button>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <Badge tone={row.segment === "industry" ? "amber" : "blue"}>{ct.segment[row.segment]}</Badge>
          <Badge tone="gray">{uni ? ct.kind[row.kind] : row.role ? t.roles[row.role] : ct.kind.individual}</Badge>
          {uni ? (
            <Badge tone={INST_TONE[row.account_status] ?? "gray"}>{o.inst.status[row.account_status as keyof typeof o.inst.status] ?? row.account_status}</Badge>
          ) : (
            row.account_status !== "active" && (
              <Badge tone={USER_TONE[row.account_status] ?? "gray"}>
                {ADMIN_TEXT[locale].status[row.account_status as keyof (typeof ADMIN_TEXT)["en"]["status"]] ?? row.account_status}
              </Badge>
            )
          )}
        </p>
        <p className="mt-1 text-xs text-muted">
          {ct.cols.joined}: {date(row.joined_at)}
        </p>
      </td>
      <td className="px-4 py-3">
        <p dir="ltr" className="text-start">
          {row.email || "—"}
        </p>
        <p className="text-xs text-muted text-start" dir="ltr">
          {row.phone || "—"}
        </p>
        {row.location && <p className="text-xs text-muted">{row.location}</p>}
      </td>
      <td className="px-4 py-3">
        {sub ? (
          <>
            <p className="font-medium">
              {sub.plan.name}
              {!sub.plan.is_free && <span className="font-normal text-muted"> · {sub.billing_period === "year" ? ct.yearly : ct.monthly}</span>}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone={SUB_TONE[sub.status] ?? "gray"}>{o.billing.subStatus[sub.status]}</Badge>
              {row.pending_payment && <Badge tone="amber">{ct.awaitingPayment}</Badge>}
            </div>
          </>
        ) : (
          <span className="text-muted">{ct.noPlan}</span>
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3">{date(sub?.started_at)}</td>
      <td className="whitespace-nowrap px-4 py-3">
        {date(ends)}
        {sub?.status === "trial" && sub.trial_ends_at && <p className="text-xs text-muted">{o.billing.subStatus.trial}</p>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{money(row.paid, locale)}</td>
      <td className="px-4 py-3 text-end">
        <RowMenu
          label={ct.actions.menu}
          items={rowActions(row).map((key) => ({
            key,
            label: ct.actions[key],
            danger: key === "delete" || key.startsWith("suspend"),
            separated: key === "delete",
          }))}
          onPick={onAction}
        />
      </td>
    </tr>
  );
}

/** Edit, suspend, reactivate or delete one client, then report back. */
function ClientActionDialog({
  action,
  row,
  onClose,
  onDone,
}: {
  action: Exclude<RowAction, "view">;
  row: ClientRow;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { locale } = useLocale();
  const ct = CLIENTS_TEXT[locale];
  const dt = ct.dialogs;
  const o = ORG_TEXT[locale];
  const uni = row.kind !== "individual";
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(action !== "edit");
  const [form, setForm] = useState<Record<string, string>>({});

  // Edit starts from the full record, not the table row.
  useEffect(() => {
    if (action !== "edit") return;
    clientsApi
      .detail(row.kind, row.id)
      .then((d) => {
        setForm(
          d.kind === "individual"
            ? {
                full_name: d.profile.full_name,
                email: d.profile.email,
                phone: d.profile.phone,
                organization: d.profile.organization,
                signup_type: d.profile.signup_type,
              }
            : {
                name: row.name,
                contact_name: d.profile.contact_name,
                contact_email: d.profile.contact_email,
                contact_phone: d.profile.contact_phone,
                city: d.profile.city,
                country: d.profile.country,
              },
        );
        setLoaded(true);
      })
      .catch((e) => setError(errorText(e, o.common.loadError)));
  }, [action, row.kind, row.id, row.name, o.common.loadError]);

  const needsReason = action === "suspendPlan" || action === "suspendAccount" || action === "delete";
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit() {
    setPending(true);
    setError(null);
    const r = reason.trim();
    try {
      let message: string = dt.done.saved;
      if (action === "edit") {
        if (uni) await clientsApi.editUniversity(row.id, form);
        else await clientsApi.editIndividual(row.id, form);
      } else if (action === "suspendPlan" || action === "activatePlan") {
        const id = row.subscription!.id;
        await billingApi.subscriptionAction(id, action === "suspendPlan" ? "suspend" : "activate", r);
        message = action === "suspendPlan" ? dt.done.suspended : dt.done.activated;
      } else if (action === "suspendAccount") {
        await (uni ? institutionsApi.suspend(row.id, r) : userActions.suspend(row.id, r));
        message = dt.done.suspended;
      } else if (action === "activateAccount") {
        await (uni ? institutionsApi.activate(row.id) : userActions.activate(row.id));
        message = dt.done.activated;
      } else {
        await userActions.remove(row.id, r);
        message = dt.done.deleted;
      }
      onDone(message);
    } catch (e) {
      setError(errorText(e, o.common.loadError));
      setPending(false);
    }
  }

  const copy: Record<Exclude<RowAction, "view" | "edit">, { title: string; body: string; confirm: string }> = {
    suspendPlan: { title: dt.suspendPlanTitle, body: dt.suspendPlanBody, confirm: dt.confirm.suspend },
    activatePlan: { title: dt.activatePlanTitle, body: dt.activatePlanBody, confirm: dt.confirm.activate },
    suspendAccount: { title: dt.suspendAccountTitle, body: uni ? dt.suspendUniversityBody : dt.suspendAccountBody, confirm: dt.confirm.suspend },
    activateAccount: { title: dt.activateAccountTitle, body: dt.activateAccountBody, confirm: dt.confirm.activate },
    delete: { title: dt.deleteTitle, body: dt.deleteBody, confirm: dt.confirm.delete },
  };
  const c = action === "edit" ? { title: dt.editTitle(row.name), body: "", confirm: dt.save } : copy[action];
  const f = dt.fields;

  return (
    <Dialog
      title={c.title}
      subtitle={action === "edit" ? undefined : `${row.name}${row.email ? ` · ${row.email}` : ""}`}
      body={c.body || undefined}
      error={error}
      pending={pending}
      danger={action === "delete" || action === "suspendPlan" || action === "suspendAccount"}
      wide={action === "edit"}
      confirmLabel={c.confirm}
      cancelLabel={dt.cancel}
      pendingLabel={dt.working}
      confirmDisabled={!loaded || (needsReason && reason.trim().length < 3)}
      onSubmit={submit}
      onClose={onClose}
    >
      {action === "edit" && loaded && (
        <div className="grid gap-4 sm:grid-cols-2">
          {uni ? (
            <>
              <Field label={f.uniName} value={form.name ?? ""} onChange={set("name")} required />
              <Field label={f.contactName} value={form.contact_name ?? ""} onChange={set("contact_name")} />
              <Field label={f.email} type="email" dir="ltr" value={form.contact_email ?? ""} onChange={set("contact_email")} />
              <Field label={f.phone} type="tel" dir="ltr" value={form.contact_phone ?? ""} onChange={set("contact_phone")} />
              <Field label={f.city} value={form.city ?? ""} onChange={set("city")} />
              <Field label={f.country} value={form.country ?? ""} onChange={set("country")} />
            </>
          ) : (
            <>
              <Field label={f.name} value={form.full_name ?? ""} onChange={set("full_name")} required minLength={2} />
              <Field label={f.email} type="email" dir="ltr" value={form.email ?? ""} onChange={set("email")} required />
              <Field label={f.phone} type="tel" dir="ltr" value={form.phone ?? ""} onChange={set("phone")} />
              <Field label={f.organization} value={form.organization ?? ""} onChange={set("organization")} />
              <div className="sm:col-span-2">
                <Select label={f.type} value={form.signup_type ?? ""} onChange={set("signup_type")}>
                  {!form.signup_type && <option value="">—</option>}
                  {(["student", "researcher", "lecturer", "industry"] as const).map((k) => (
                    <option key={k} value={k}>
                      {dt.signupTypes[k]}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}
        </div>
      )}
      {needsReason && (
        <div>
          <TextArea label={dt.reason} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
          <p className="mt-1 text-xs text-muted">{dt.reasonHint}</p>
        </div>
      )}
    </Dialog>
  );
}

/* ----------------------------------------------------------------- detail drawer */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Facts({ items }: { items: [string, React.ReactNode][] }) {
  const shown = items.filter(([, v]) => v !== "" && v !== null && v !== undefined);
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {shown.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ClientDrawer({ row, onClose }: { row: ClientRow; onClose: () => void }) {
  const { locale, t } = useLocale();
  const ct = CLIENTS_TEXT[locale];
  const d = ct.detail;
  const f = d.fields;
  const o = ORG_TEXT[locale];
  const [data, setData] = useState<ClientDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      clientsApi
        .detail(row.kind, row.id)
        .then(setData)
        .catch((e) => setError(errorText(e, o.common.loadError)));
    }, 0);
    return () => clearTimeout(id);
  }, [row.kind, row.id, o.common.loadError]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const date = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso)) : "");
  const dateTime = (iso: string | null | undefined) =>
    iso ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : d.never;
  const ltr = (v: string) => (v ? <span dir="ltr">{v}</span> : "");
  const LOCALES: Record<string, string> = { en: "English", so: "Soomaali", ar: "العربية" };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label={d.close} onClick={onClose} className="absolute inset-0 bg-primary/40" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={row.name}
        className="relative flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-white shadow-lift"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">{row.kind !== "individual" ? ct.kind[row.kind] : ct.kind.individual}</p>
            <h2 className="mt-1 truncate font-display text-2xl">{row.name}</h2>
            <p className="truncate text-sm text-muted" dir="ltr">
              {row.email}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={d.close} className="grid size-9 shrink-0 place-items-center rounded-full border border-line hover:bg-soft">
            <CloseIcon className="size-4" />
          </button>
        </header>

        <div className="space-y-6 px-6 py-6">
          <ErrorNote message={error} />
          {!data && !error && <p className="text-muted">…</p>}

          {data && (
            <>
              <div className="flex flex-wrap gap-2">
                <Link href="/admin/subscriptions" className={buttonClass("outline", "sm")}>
                  {d.manage}
                </Link>
                {data.kind === "individual" ? (
                  <Link href="/admin/users" className={buttonClass("outline", "sm")}>
                    {d.manageUser}
                  </Link>
                ) : (
                  <Link href="/admin/institutions" className={buttonClass("outline", "sm")}>
                    {d.manageUniversity}
                  </Link>
                )}
              </div>

              <Section title={d.profile}>
                {data.kind === "individual" ? (
                  <Facts
                    items={[
                      [f.email, ltr(data.profile.email)],
                      [f.phone, ltr(data.profile.phone)],
                      [f.role, t.roles[data.profile.role] ?? data.profile.role],
                      [f.signupType, data.profile.signup_type ? (t.roles[data.profile.signup_type as keyof typeof t.roles] ?? data.profile.signup_type) : ""],
                      [f.organization, data.profile.organization],
                      [f.language, LOCALES[data.profile.locale] ?? data.profile.locale],
                      [f.status, ADMIN_TEXT[locale].status[data.profile.status as keyof (typeof ADMIN_TEXT)["en"]["status"]] ?? data.profile.status],
                      [f.statusReason, data.profile.status_reason],
                      [f.joined, date(data.profile.joined_at)],
                      [f.lastLogin, dateTime(data.profile.last_login)],
                      [f.sessions, String(data.sessions)],
                      [f.interests, data.profile.research_interests],
                      [f.bio, data.profile.bio],
                    ]}
                  />
                ) : (
                  <Facts
                    items={[
                      [f.domain, ltr(data.profile.domain)],
                      [f.location, [data.profile.city, data.profile.country].filter(Boolean).join(", ")],
                      [f.contact, data.profile.contact_name],
                      [f.email, ltr(data.profile.contact_email)],
                      [f.phone, ltr(data.profile.contact_phone)],
                      [f.status, o.inst.status[data.profile.status]],
                      [f.verified, data.profile.verified ? d.yes : d.no],
                      [f.joined, date(data.profile.joined_at)],
                      [f.decided, date(data.profile.decided_at)],
                      [f.rejection, data.profile.rejection_reason],
                      [f.suspension, data.profile.suspension_reason],
                      [f.message, data.profile.message],
                    ]}
                  />
                )}
              </Section>

              <Section title={d.history}>
                {data.subscriptions.length === 0 ? (
                  <p className="text-sm text-muted">{d.noData}</p>
                ) : (
                  <ul className="space-y-3">
                    {data.subscriptions.map((sub) => (
                      <li key={sub.id} className="rounded-lg border border-line p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">
                            {sub.plan.name}
                            {!sub.plan.is_free && <span className="font-normal text-muted"> · {sub.billing_period === "year" ? ct.yearly : ct.monthly}</span>}
                          </p>
                          <Badge tone={SUB_TONE[sub.status] ?? "gray"}>{o.billing.subStatus[sub.status]}</Badge>
                        </div>
                        <div className="mt-3">
                          <Facts
                            items={[
                              [f.started, date(sub.started_at)],
                              [f.periodEnd, date(sub.current_period_end)],
                              [f.trialEnds, date(sub.trial_ends_at)],
                              [f.statusReason, sub.status_reason],
                            ]}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title={`${d.payments} · ${d.paidTotal}: ${money(data.paid_total, locale)}`}>
                {data.payments.length === 0 ? (
                  <p className="text-sm text-muted">{d.noData}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-muted">
                        <tr>
                          {[f.date, f.amount, f.method, f.reference, f.status].map((h) => (
                            <th key={h} className="pb-2 text-start font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.payments.map((p) => (
                          <tr key={p.id} className="border-t border-line">
                            <td className="py-2 pe-3 whitespace-nowrap">{date(p.paid_at ?? p.created_at)}</td>
                            <td className="py-2 pe-3 whitespace-nowrap tabular-nums">{formatMoney(p.amount, p.currency, locale)}</td>
                            <td className="py-2 pe-3">{o.billing.provider[p.provider] ?? p.provider}</td>
                            <td className="py-2 pe-3" dir="ltr">
                              {p.reference || "—"}
                            </td>
                            <td className="py-2">
                              <Badge tone={PAY_TONE[p.status] ?? "gray"}>{o.billing.payStatus[p.status]}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>

              {data.kind !== "individual" && (
                <Section title={`${d.members} (${data.members.list.length})`}>
                  {data.members.list.length === 0 ? (
                    <p className="text-sm text-muted">{d.noData}</p>
                  ) : (
                    <ul className="divide-y divide-line text-sm">
                      {data.members.list.map((m) => (
                        <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <p className="font-medium">{m.full_name}</p>
                            <p className="truncate text-xs text-muted" dir="ltr">
                              {m.email}
                              {m.phone ? ` · ${m.phone}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted">
                            <Badge tone={m.membership_status === "active" ? "green" : "gray"}>{m.membership_role === "admin" ? t.roles.inst_admin : (t.roles[m.membership_role as keyof typeof t.roles] ?? m.membership_role)}
                            </Badge>
                            {f.lastLogin}: {dateTime(m.last_login)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              )}

              <Section title={d.research}>
                <Facts
                  items={[
                    [f.total, String(data.research.total)],
                    [f.published, String(data.research.published)],
                  ]}
                />
                {data.research.recent.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {data.research.recent.map((r) => (
                      <li key={r.id} className="flex justify-between gap-3">
                        <span className="truncate">{r.title}</span>
                        <span className="shrink-0 text-xs text-muted">
                          {data.kind !== "individual" ? `${r.owner} · ` : ""}
                          {date(r.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {data.kind === "individual" && (
                <Section title={d.repositories}>
                  {data.repositories.length === 0 ? (
                    <p className="text-sm text-muted">{d.noData}</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm">
                      {data.repositories.map((r) => (
                        <li key={r.id} className="flex justify-between gap-3">
                          <span className="truncate">{r.name}</span>
                          <span className="shrink-0 text-xs text-muted">
                            {ct.usage.research(r.research)} · {r.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              )}

              <Section title={d.support}>
                <Facts
                  items={[
                    [f.total, String(data.support.total)],
                    [f.openTickets, String(data.support.open)],
                  ]}
                />
                {data.support.recent.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {data.support.recent.map((tk) => (
                      <li key={tk.id} className="flex justify-between gap-3">
                        <span className="truncate">{tk.subject}</span>
                        <span className="shrink-0 text-xs text-muted">{date(tk.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
