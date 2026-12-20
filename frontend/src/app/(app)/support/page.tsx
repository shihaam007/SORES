"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Conversation, TICKET_TONE } from "@/components/support/Conversation";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";
import { RS_TEXT } from "@/lib/rs-text";
import {
  CATEGORIES,
  USER_PRIORITIES,
  openParam,
  supportApi,
  type Ticket,
  type TicketCategory,
  type TicketPriority,
} from "@/lib/support-api";

export default function SupportPage() {
  const { locale } = useLocale();
  const s = RS_TEXT[locale].support;
  const c = ORG_TEXT[locale].common;
  const [rows, setRows] = useState<Ticket[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Notification links: /support?open=<id> (the app shell renders pages only in the browser).
  const [openId, setOpenId] = useState<string | null>(openParam);
  const [version, setVersion] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    supportApi
      .mine({ page, page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)))
      .finally(() => setLoading(false));
  }, [page, c.loadError]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, version]);

  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  if (openId) {
    return (
      <TicketView
        id={openId}
        onBack={() => {
          setOpenId(null);
          setVersion((v) => v + 1);
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-10 sm:px-8 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[32px] leading-tight">{s.title}</h1>
          <p className="mt-2 text-muted">{s.subtitle}</p>
        </div>
        <Button onClick={() => setCreating(true)}>{s.add}</Button>
      </div>

      <div className="mt-6 space-y-3" aria-live="polite">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <Card className={`mt-4 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[s.cols.ticket, s.cols.subject, s.cols.status, s.cols.updated].map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr
                key={t.id}
                className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-soft"
                onClick={() => setOpenId(t.id)}
              >
                <td className="whitespace-nowrap px-4 py-3 font-medium" dir="ltr">
                  {t.reference}
                </td>
                <td className="px-4 py-3">
                  <button type="button" className="text-start hover:underline" onClick={() => setOpenId(t.id)}>
                    {t.subject}
                  </button>
                  <p className="text-xs text-muted">{s.category[t.category]}</p>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={TICKET_TONE[t.status]}>{s.status[t.status]}</Badge>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(t.last_activity_at))}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-muted">
                  {s.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />

      {creating && (
        <NewTicketDialog
          onClose={() => setCreating(false)}
          onDone={(t) => {
            setCreating(false);
            setNotice(s.done.created);
            setOpenId(t.id);
          }}
        />
      )}
    </div>
  );
}

function NewTicketDialog({ onClose, onDone }: { onClose: () => void; onDone: (t: Ticket) => void }) {
  const { locale } = useLocale();
  const s = RS_TEXT[locale].support;
  const c = ORG_TEXT[locale].common;
  const [form, setForm] = useState({
    subject: "",
    category: "technical" as TicketCategory,
    priority: "normal" as TicketPriority,
    body: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <Dialog
      title={s.add}
      wide
      error={error}
      pending={pending}
      confirmLabel={s.send}
      cancelLabel={c.cancel}
      pendingLabel={s.sending}
      confirmDisabled={form.subject.trim().length < 3 || form.body.trim().length < 5}
      onClose={onClose}
      onSubmit={async () => {
        setError(null);
        setPending(true);
        try {
          onDone(await supportApi.create({ ...form, subject: form.subject.trim(), body: form.body.trim() }));
        } catch (e) {
          setError(errorText(e, c.loadError));
          setPending(false);
        }
      }}
    >
      <Field label={s.fields.subject} value={form.subject} maxLength={200} required autoFocus onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={s.fields.category} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TicketCategory })}>
          {CATEGORIES.map((k) => (
            <option key={k} value={k}>
              {s.category[k]}
            </option>
          ))}
        </Select>
        <Select label={s.fields.priority} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}>
          {USER_PRIORITIES.map((k) => (
            <option key={k} value={k}>
              {s.priority[k]}
            </option>
          ))}
        </Select>
      </div>
      <TextArea label={s.fields.message} rows={6} maxLength={5000} required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
    </Dialog>
  );
}

function TicketView({ id, onBack }: { id: string; onBack: () => void }) {
  const { locale } = useLocale();
  const s = RS_TEXT[locale].support;
  const c = ORG_TEXT[locale].common;
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    supportApi.get(id).then(setTicket).catch((e) => setError(errorText(e, c.loadError)));
  }, [id, c.loadError]);

  async function send() {
    if (!reply.trim()) return;
    setPending(true);
    setError(null);
    try {
      setTicket(await supportApi.reply(id, reply.trim()));
      setReply("");
      setNotice(s.done.sent);
    } catch (e) {
      setError(errorText(e, c.loadError));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-[800px] px-4 py-10 sm:px-8 sm:py-14">
      <button type="button" onClick={onBack} className="text-sm text-muted hover:text-primary">
        <span className="rtl:hidden">←</span>
        <span className="hidden rtl:inline">→</span> {s.allTickets}
      </button>
      <ErrorNote message={ticket ? null : error} />
      {ticket && (
        <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted" dir="ltr">
                {ticket.reference}
              </p>
              <h1 className="font-display text-2xl leading-tight">{ticket.subject}</h1>
              <p className="mt-1 text-sm text-muted">{s.category[ticket.category]}</p>
            </div>
            <Badge tone={TICKET_TONE[ticket.status]}>{s.status[ticket.status]}</Badge>
          </div>

          <div className="mt-6">
            <Conversation messages={ticket.messages} />
          </div>

          <div className="mt-6 space-y-3" aria-live="polite">
            <Notice message={notice} />
            <ErrorNote message={error} />
          </div>

          {ticket.status === "closed" ? (
            <p className="mt-4 rounded-lg bg-soft px-4 py-3 text-sm text-muted">{s.closedNote}</p>
          ) : (
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <TextArea label={s.replyLabel} rows={4} maxLength={5000} value={reply} onChange={(e) => setReply(e.target.value)} />
              <div className="flex flex-wrap justify-between gap-3">
                <Button variant="ghost" onClick={() => setConfirmClose(true)}>
                  {s.close}
                </Button>
                <Button type="submit" disabled={pending || !reply.trim()}>
                  {pending ? s.sending : s.send}
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      {confirmClose && ticket && (
        <CloseDialog
          id={ticket.id}
          onClose={() => setConfirmClose(false)}
          onDone={(t) => {
            setConfirmClose(false);
            setTicket(t);
            setNotice(s.done.closed);
          }}
        />
      )}
    </div>
  );
}

function CloseDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: (t: Ticket) => void }) {
  const { locale } = useLocale();
  const s = RS_TEXT[locale].support;
  const c = ORG_TEXT[locale].common;
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      title={s.closeTitle}
      body={s.closeBody}
      error={error}
      pending={pending}
      confirmLabel={s.close}
      cancelLabel={c.cancel}
      pendingLabel={c.saving}
      onClose={onClose}
      onSubmit={async () => {
        setPending(true);
        try {
          onDone(await supportApi.close(id));
        } catch (e) {
          setError(errorText(e, c.loadError));
          setPending(false);
        }
      }}
    />
  );
}
