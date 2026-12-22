"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Notice, Pager, TextArea, errorText, type Tone } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { verificationAdminApi, type AdminVerification, type VerificationStatus } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";

const TONE: Record<string, Tone> = { pending: "amber", verified: "green", rejected: "red" };
const FILTERS: VerificationStatus[] = ["pending", "verified", "rejected", ""];

/**
 * Super Admin: academic verification requests. Verifying never takes a payment; a plan on academic prices
 * opens once it is both paid (confirmed by WaafiPay or an admin) and verified, in either order.
 */
export default function AdminVerificationsPage() {
  const { locale } = useLocale();
  const o = ORG_TEXT[locale];
  const c = CHECKOUT_TEXT[locale];
  const t = c.admin.verifications;
  const [status, setStatus] = useState<VerificationStatus>("pending");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminVerification[] | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<AdminVerification | null>(null);

  const load = useCallback(() => {
    verificationAdminApi
      .list({ status, page })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.errors.generic)));
  }, [status, page, c.errors.generic]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  async function verify(v: AdminVerification) {
    setBusy(v.id);
    setNotice(null);
    try {
      await verificationAdminApi.review(v.id, "verify");
      setNotice(t.verified);
      load();
    } catch (e) {
      setError(errorText(e, c.errors.generic));
    } finally {
      setBusy(null);
    }
  }

  const date = (iso: string) => new Intl.DateTimeFormat(locale === "so" ? "en-GB" : locale, { dateStyle: "medium" }).format(new Date(iso));

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{t.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t.subtitle}</p>

      <div role="tablist" aria-label={t.status} className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f || "all"}
            type="button"
            role="tab"
            aria-selected={status === f}
            onClick={() => {
              setStatus(f);
              setPage(1);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              status === f ? "border-primary bg-primary text-white" : "border-line bg-white text-primary hover:bg-soft"
            }`}
          >
            {f ? c.verify.status[f] : t.all}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <Card className="mt-4 overflow-x-auto p-0">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-line bg-page text-start text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 text-start font-semibold">{t.person}</th>
              <th className="px-4 py-3 text-start font-semibold">{t.email}</th>
              <th className="px-4 py-3 text-start font-semibold">{t.institution}</th>
              <th className="px-4 py-3 text-start font-semibold">{t.submitted}</th>
              <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">{t.empty}</td>
              </tr>
            )}
            {rows?.map((v) => (
              <tr key={v.id} className="border-b border-line last:border-0 align-top">
                <td className="px-4 py-3">
                  <p className="font-medium text-primary">{v.user.full_name || v.user.email}</p>
                  <p className="text-xs text-muted" dir="ltr">{v.user.email}</p>
                </td>
                <td className="px-4 py-3" dir="ltr">{v.institutional_email}</td>
                <td className="px-4 py-3">
                  <p>{v.institution_name}</p>
                  {v.domain_match && <p className="text-xs text-emerald-800">{t.match}: {v.domain_match}</p>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-muted">{date(v.submitted_at)}</td>
                <td className="px-4 py-3">
                  <Badge tone={TONE[v.status] ?? "gray"}>{c.verify.status[v.status]}</Badge>
                  {v.review_note && <p className="mt-1 max-w-[220px] text-xs text-muted">{v.review_note}</p>}
                  {v.reviewed_by && <p className="mt-0.5 text-xs text-muted">{v.reviewed_by}</p>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    {v.status !== "verified" && (
                      <Button size="sm" disabled={busy !== null} onClick={() => verify(v)}>
                        {busy === v.id ? "…" : t.verify}
                      </Button>
                    )}
                    {v.status !== "rejected" && (
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setRejecting(v)}>
                        {t.reject}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={o.common} />

      {rejecting && (
        <RejectDialog
          key={rejecting.id}
          row={rejecting}
          t={t}
          fallback={c.errors.generic}
          onClose={() => setRejecting(null)}
          onDone={() => {
            setRejecting(null);
            setNotice(t.rejected);
            load();
          }}
        />
      )}
    </div>
  );
}

type T = (typeof CHECKOUT_TEXT)["en"]["admin"]["verifications"];

function RejectDialog({ row, t, fallback, onClose, onDone }: { row: AdminVerification; t: T; fallback: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason.trim()) return setError(t.reasonNeeded);
    setPending(true);
    setError(null);
    try {
      await verificationAdminApi.review(row.id, "reject", reason.trim());
      onDone();
    } catch (e) {
      setPending(false);
      setError(errorText(e, fallback));
    }
  }

  return (
    <Dialog
      title={t.rejectTitle}
      subtitle={`${row.user.full_name || row.user.email} · ${row.institutional_email}`}
      error={error}
      pending={pending}
      danger
      confirmLabel={t.reject}
      cancelLabel={t.cancel}
      pendingLabel={t.saving}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextArea label={t.reason} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required />
    </Dialog>
  );
}
