"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { PageHeader } from "@/components/PageHeader";
import { ThesisAccessDialog } from "@/components/thesis/ThesisAccessDialog";
import { Button, Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisAdminApi, type AdminThesisAccess, type ThesisUsage, type UsageNumbers } from "@/lib/thesis-api";
import { THESIS_TEXT, WORK_TEXT } from "@/lib/thesis-text";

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

      <UsageSection />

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

const PERIODS = [7, 30, 90, 365];

/** T083: AI steps, tokens and estimated cost over a period, by provider, step, person and thesis. */
function UsageSection() {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const u = tx.admin.usage;
  const [days, setDays] = useState(30);
  const [data, setData] = useState<ThesisUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisAdminApi
      .usage(days)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e) => alive && setError(errorText(e, tx.errors.load)));
    return () => {
      alive = false;
    };
  }, [days, tx.errors.load]);

  const num = new Intl.NumberFormat(locale === "ar" ? "ar" : "en-GB");
  const money = (v: number | null) => (v === null ? "—" : `$${v.toFixed(v < 1 ? 4 : 2)}`);
  const cells = (n: UsageNumbers) => [num.format(n.jobs), num.format(n.failed), num.format(n.input_tokens), num.format(n.output_tokens), money(n.cost)];
  const head = [u.steps, u.failed, u.tokensIn, u.tokensOut, u.cost];

  return (
    <section aria-labelledby="usage-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="usage-title" className="font-display text-xl text-primary">
            {u.title}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{u.hint}</p>
        </div>
        <Select label={u.days} value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {u.last(p)}
            </option>
          ))}
        </Select>
      </div>
      <ErrorNote message={error} />
      {!data && !error && <div className="h-40 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {head.map((label, i) => (
              <Card key={label} className="p-4">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1 font-display text-2xl tabular-nums text-primary">{cells(data.total)[i]}</p>
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted">{u.models(data.models.writer, data.models.researcher)}</p>
          {!data.priced && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{u.noPrice}</p>}
          {data.total.jobs === 0 ? (
            <p className="text-sm text-muted">{u.none}</p>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <UsageTable title={u.byProvider} first={u.byProvider} head={head} rows={data.providers.map((r) => [[r.provider], ...cells(r).map((c) => [c])])} />
              <UsageTable title={u.byKind} first={u.byKind} head={head} rows={data.kinds.map((r) => [[u.kinds[r.kind] ?? r.kind], ...cells(r).map((c) => [c])])} />
              <UsageTable
                title={u.byUser}
                first={u.person}
                head={[u.theses, ...head]}
                rows={data.users.map((r) => [
                  r.user ? [r.user.full_name || r.user.email, r.user.email] : ["—"],
                  [num.format(r.theses)],
                  ...cells(r).map((c) => [c]),
                ])}
              />
              <UsageTable
                title={u.byThesis}
                first={u.thesis}
                head={[u.stage, ...head]}
                rows={data.theses.map((r) => [[r.title, r.owner?.email ?? ""], [WORK_TEXT[locale].stages[r.stage] ?? r.stage], ...cells(r).map((c) => [c])])}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Each cell is one or two lines (name and, smaller, the email). */
function UsageTable({ title, first, head, rows }: { title: string; first: string; head: string[]; rows: string[][][] }) {
  return (
    <Card className="overflow-x-auto p-0">
      <h3 className="px-4 pt-4 text-sm font-semibold text-primary">{title}</h3>
      <table className="mt-2 w-full min-w-max text-sm">
        <thead className="text-xs text-muted">
          <tr>
            {[first, ...head].map((h, i) => (
              <th key={h + i} scope="col" className={`border-b border-line px-4 py-2 font-medium ${i ? "text-end" : "text-start"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-b border-line-soft last:border-0">
              {r.map((lines, ci) => (
                <td key={ci} className={`px-4 py-2 tabular-nums ${ci ? "text-end" : "max-w-[18rem] text-start"}`}>
                  {lines.map((line, li) => (
                    <span key={li} className={li ? "block truncate text-xs text-muted" : ci ? "block" : "block truncate font-medium text-primary"}>
                      {line}
                    </span>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
