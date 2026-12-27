"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { PageHeader } from "@/components/PageHeader";
import { ThesisAccessDialog } from "@/components/thesis/ThesisAccessDialog";
import { Button, Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisAdminApi, type AdminThesisAccess } from "@/lib/thesis-api";
import { THESIS_TEXT } from "@/lib/thesis-text";

const PAGE_SIZE = 20;

/** Super Admin: everyone who bought or was granted the AI Thesis Agent; grant by user ID, revoke per row. */
export default function AdminThesisPage() {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const a = tx.admin;
  const [q, setQ] = useState("");
  const [source, setSource] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminThesisAccess[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [granting, setGranting] = useState(false);
  const [editing, setEditing] = useState<AdminThesisAccess | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    thesisAdminApi
      .list({ q: q.trim(), source, active, page })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, tx.errors.load)))
      .finally(() => setLoading(false));
  }, [q, source, active, page, tx.errors.load]);

  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q, version]);

  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { dateStyle: "medium" });
  const done = (message: string) => {
    setGranting(false);
    setEditing(null);
    setNotice(message);
    setVersion((v) => v + 1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={tx.nav}
        title={a.title}
        subtitle={a.subtitle}
        actions={<Button onClick={() => setGranting(true)}>{a.grant}</Button>}
      />
      <Notice message={notice} />
      <ErrorNote message={error} />

      <Card className="grid gap-4 p-5 sm:grid-cols-[2fr_1fr_1fr]">
        <Field
          label={a.search}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label={a.cols.source}
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{a.source.all}</option>
          <option value="purchase">{a.source.purchase}</option>
          <option value="grant">{a.source.grant}</option>
        </Select>
        <Select
          label={a.cols.status}
          value={active}
          onChange={(e) => {
            setActive(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{a.state.all}</option>
          <option value="true">{a.state.true}</option>
          <option value="false">{a.state.false}</option>
        </Select>
      </Card>

      <p className="text-sm text-muted">{a.count(count)}</p>
      <Card className={`overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line text-start text-xs text-muted">
            <tr>
              {[a.cols.person, a.cols.source, a.cols.status, a.cols.since, a.cols.theses, a.cols.by, a.cols.actions].map((h, i) => (
                <th key={i} scope="col" className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.user.id}>
                <td className="px-4 py-3">
                  <span className="block font-medium text-primary">{r.user.full_name}</span>
                  <span className="block text-xs text-muted">{r.user.email}</span>
                </td>
                <td className="px-4 py-3">{a.source[r.source]}</td>
                <td className="px-4 py-3">
                  <Badge tone={r.active ? "green" : "red"}>{r.active ? a.active : a.revoked}</Badge>
                  {r.reason && <p className="mt-1 max-w-[14rem] text-xs text-muted">{r.reason}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">
                  {r.active ? (r.granted_at ? fmt.format(new Date(r.granted_at)) : "") : r.revoked_at ? fmt.format(new Date(r.revoked_at)) : ""}
                </td>
                <td className="px-4 py-3 text-muted">{r.theses}</td>
                <td className="px-4 py-3 text-muted">{(r.active ? r.granted_by : r.revoked_by)?.full_name ?? "—"}</td>
                <td className="px-4 py-3 text-end">
                  <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                    {r.active ? a.revoke : a.grant}
                  </Button>
                </td>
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
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={{ prev: a.previous, next: a.next, page: a.page }} />

      {granting && <GrantDialog onClose={() => setGranting(false)} onDone={done} />}
      {editing && <ThesisAccessDialog user={editing.user} onClose={() => setEditing(null)} onDone={done} />}
    </div>
  );
}

function GrantDialog({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const a = tx.admin;
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const row = await thesisAdminApi.grant(userId.trim(), reason);
      onDone(`${a.card}: ${a.active} — ${row.user.full_name}`);
    } catch (e) {
      setError(errorText(e, tx.errors.generic));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={a.grantTitle}
      subtitle={a.grantHint}
      error={error}
      pending={pending}
      confirmLabel={a.save}
      cancelLabel={a.cancel}
      pendingLabel="…"
      confirmDisabled={!/^[0-9a-f-]{36}$/i.test(userId.trim())}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Field label={a.userId} value={userId} dir="ltr" onChange={(e) => setUserId(e.target.value)} />
        <TextArea label={a.reason} value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Dialog>
  );
}
