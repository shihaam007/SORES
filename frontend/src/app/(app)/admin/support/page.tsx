"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Badge, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Conversation, PRIORITY_TONE, TICKET_TONE } from "@/components/support/Conversation";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { RS_TEXT, type RSText } from "@/lib/rs-text";
import {
  CATEGORIES,
  PRIORITIES,
  TICKET_STATUSES,
  openParam,
  supportApi,
  type SupportSummary,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/support-api";

const ACTIVE: TicketStatus[] = ["open", "in_progress", "waiting_user"];

/** Status names from the support team's side ("waiting for the user", not "waiting for you"). */
const staffStatus = (t: RSText) => ({ ...t.support.status, waiting_user: t.adminSupport.waitingUser });

export default function AdminSupportPage() {
  const { locale } = useLocale();
  const t = RS_TEXT[locale];
  const a = t.adminSupport;
  const c = ORG_TEXT[locale].common;
  const [summary, setSummary] = useState<SupportSummary | null>(null);
  const [filters, setFilters] = useState({ status: "active", category: "", priority: "", unassigned: false, search: "", page: 1 });
  const [rows, setRows] = useState<Ticket[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(openParam);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    supportApi
      .all({
        status: filters.status === "active" ? ACTIVE : filters.status || undefined,
        category: filters.category,
        priority: filters.priority,
        unassigned: filters.unassigned ? "true" : undefined,
        search: filters.search.trim(),
        page: filters.page,
        page_size: PAGE_SIZE,
      })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)))
      .finally(() => setLoading(false));
  }, [filters, c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, filters.search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, filters.search, version]);

  useEffect(() => {
    supportApi.summary().then(setSummary).catch(() => setSummary(null));
  }, [version]);

  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  const cards = summary
    ? [
        { label: a.summary.open, value: summary.by_status.open },
        { label: a.summary.inProgress, value: summary.by_status.in_progress },
        { label: a.summary.unassigned, value: summary.unassigned },
        { label: a.summary.mine, value: summary.assigned_to_me },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{a.title}</h1>
      <div className="mt-6">
        <AdminTabs />
      </div>

      {openId ? (
        <StaffTicket
          id={openId}
          onBack={() => {
            setOpenId(null);
            setVersion((v) => v + 1);
          }}
        />
      ) : (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cards.map((card) => (
              <Card key={card.label} className="border-t-[3px] border-t-accent p-5">
                <p className="text-sm text-muted">{card.label}</p>
                <p className="mt-2 font-display text-2xl font-extrabold tabular-nums">{card.value}</p>
              </Card>
            ))}
          </section>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={c.search} value={filters.search} placeholder={a.searchPlaceholder} onChange={(e) => set({ search: e.target.value })} />
            <Select label={t.support.cols.status} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="active">{a.active}</option>
              <option value="">{a.allStatuses}</option>
              {TICKET_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {staffStatus(t)[s]}
                </option>
              ))}
            </Select>
            <Select label={t.support.fields.category} value={filters.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">{a.allCategories}</option>
              {CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {t.support.category[k]}
                </option>
              ))}
            </Select>
            <Select label={t.support.fields.priority} value={filters.priority} onChange={(e) => set({ priority: e.target.value })}>
              <option value="">{a.allPriorities}</option>
              {PRIORITIES.map((k) => (
                <option key={k} value={k}>
                  {t.support.priority[k]}
                </option>
              ))}
            </Select>
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={filters.unassigned}
              onChange={(e) => set({ unassigned: e.target.checked })}
              className="size-4 accent-[var(--color-accent)]"
            />
            {a.unassignedOnly}
          </label>

          <div className="mt-3">
            <ErrorNote message={error} />
          </div>

          <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
            <table className="w-full text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  {[t.support.cols.ticket, t.support.cols.subject, t.support.cols.requester, t.support.cols.priority, t.support.cols.status, t.support.cols.assigned, t.support.cols.updated].map((h) => (
                    <th key={h} className="px-4 py-3 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((tk) => (
                  <tr key={tk.id} className="cursor-pointer border-b border-line-soft align-top last:border-0 hover:bg-soft" onClick={() => setOpenId(tk.id)}>
                    <td className="whitespace-nowrap px-4 py-3 font-medium" dir="ltr">
                      {tk.reference}
                    </td>
                    <td className="max-w-[18rem] px-4 py-3">
                      <button type="button" className="text-start hover:underline" onClick={() => setOpenId(tk.id)}>
                        {tk.subject}
                      </button>
                      <p className="text-xs text-muted">{t.support.category[tk.category]}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{tk.requester?.full_name}</p>
                      <p className="text-xs text-muted">{tk.institution?.name ?? ""}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={PRIORITY_TONE[tk.priority]}>{t.support.priority[tk.priority]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={TICKET_TONE[tk.status]}>{staffStatus(t)[tk.status]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">{tk.assigned_to?.full_name ?? a.unassigned}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(tk.last_activity_at))}</td>
                  </tr>
                ))}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted">
                      {a.empty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
          <Pager page={filters.page} count={count} pageSize={PAGE_SIZE} onPage={(page) => set({ page })} labels={c} />
        </>
      )}
    </div>
  );
}

function StaffTicket({ id, onBack }: { id: string; onBack: () => void }) {
  const { locale } = useLocale();
  const { user } = useAuth();
  const t = RS_TEXT[locale];
  const a = t.adminSupport;
  const c = ORG_TEXT[locale].common;
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [reply, setReply] = useState({ body: "", internal: false, status: "" as TicketStatus | "" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    supportApi.staffGet(id).then(setTicket).catch((e) => setError(errorText(e, c.loadError)));
  }, [id, c.loadError]);

  async function run(fn: () => Promise<Ticket>, message: string) {
    setPending(true);
    setError(null);
    try {
      setTicket(await fn());
      setNotice(message);
      return true;
    } catch (e) {
      setError(errorText(e, c.loadError));
      return false;
    } finally {
      setPending(false);
    }
  }

  async function send() {
    if (!reply.body.trim()) return;
    const ok = await run(
      () => supportApi.staffReply(id, { body: reply.body.trim(), internal: reply.internal, ...(reply.status ? { status: reply.status } : {}) }),
      reply.internal ? a.done.note : a.done.sent,
    );
    if (ok) setReply({ body: "", internal: false, status: "" });
  }

  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const assignedToMe = ticket?.assigned_to?.id === user?.id;

  return (
    <div>
      <button type="button" onClick={onBack} className="text-sm text-muted hover:text-primary">
        <span className="rtl:hidden">←</span>
        <span className="hidden rtl:inline">→</span> {t.support.allTickets}
      </button>
      <ErrorNote message={ticket ? null : error} />

      {ticket && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0">
            <p className="text-sm text-muted" dir="ltr">
              {ticket.reference}
            </p>
            <h2 className="font-display text-2xl leading-tight">{ticket.subject}</h2>

            <div className="mt-6">
              <Conversation messages={ticket.messages} staff />
            </div>

            <div className="mt-6 space-y-3" aria-live="polite">
              <Notice message={notice} />
              <ErrorNote message={error} />
            </div>

            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <TextArea
                label={t.support.replyLabel}
                rows={4}
                maxLength={5000}
                value={reply.body}
                onChange={(e) => setReply({ ...reply, body: e.target.value })}
                className={`w-full rounded-lg border px-3 py-2.5 text-[15px] outline-none focus:ring-2 focus:ring-highlight ${
                  reply.internal ? "border-dashed border-amber-400 bg-amber-50" : "border-line bg-white focus:border-primary-hover"
                }`}
              />
              <div className="flex flex-wrap items-end gap-4">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={reply.internal}
                    onChange={(e) => setReply({ ...reply, internal: e.target.checked })}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  {a.internal}
                </label>
                <div className="w-52">
                  <Select label={a.statusAfter} value={reply.status} onChange={(e) => setReply({ ...reply, status: e.target.value as TicketStatus | "" })}>
                    <option value="">{a.keepStatus}</option>
                    {TICKET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {staffStatus(t)[s]}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button type="submit" className="ms-auto" disabled={pending || !reply.body.trim()}>
                  {pending ? t.support.sending : t.support.send}
                </Button>
              </div>
            </form>
          </div>

          <Card className="h-fit space-y-4 p-5">
            <p className="font-medium">{a.details}</p>
            <div className="text-sm">
              <p className="text-muted">{t.support.cols.requester}</p>
              <p>{ticket.requester?.full_name}</p>
              <p className="text-xs text-muted" dir="ltr">
                {ticket.requester?.email}
              </p>
            </div>
            <div className="text-sm">
              <p className="text-muted">{a.university}</p>
              <p>{ticket.institution?.name ?? a.none}</p>
            </div>
            <Select
              label={t.support.cols.status}
              value={ticket.status}
              disabled={pending}
              onChange={(e) => run(() => supportApi.update(id, { status: e.target.value as TicketStatus }), a.done.updated)}
            >
              {TICKET_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {staffStatus(t)[s]}
                </option>
              ))}
            </Select>
            <Select
              label={t.support.fields.priority}
              value={ticket.priority}
              disabled={pending}
              onChange={(e) => run(() => supportApi.update(id, { priority: e.target.value as TicketPriority }), a.done.updated)}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t.support.priority[p]}
                </option>
              ))}
            </Select>
            <Select
              label={t.support.fields.category}
              value={ticket.category}
              disabled={pending}
              onChange={(e) => run(() => supportApi.update(id, { category: e.target.value as TicketCategory }), a.done.updated)}
            >
              {CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {t.support.category[k]}
                </option>
              ))}
            </Select>
            <div className="text-sm">
              <p className="text-muted">{t.support.cols.assigned}</p>
              <p>{ticket.assigned_to?.full_name ?? a.unassigned}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                disabled={pending || !user}
                onClick={() => run(() => supportApi.assign(id, assignedToMe ? null : (user?.id ?? null)), a.done.assigned)}
              >
                {assignedToMe ? a.unassign : a.assignMe}
              </Button>
            </div>
            <p className="text-xs text-muted">
              {t.support.cols.updated}: {fmt.format(new Date(ticket.last_activity_at))}
            </p>
            <p className="flex gap-2">
              <Badge tone={TICKET_TONE[ticket.status]}>{staffStatus(t)[ticket.status]}</Badge>
              <Badge tone={PRIORITY_TONE[ticket.priority]}>{t.support.priority[ticket.priority]}</Badge>
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
