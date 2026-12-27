"use client";

import { useEffect, useState } from "react";
import { Badge, Dialog, TextArea, errorText } from "@/components/admin/AdminKit";
import { useLocale } from "@/lib/locale";
import { thesisAdminApi, type AdminThesisAccess } from "@/lib/thesis-api";
import { THESIS_TEXT } from "@/lib/thesis-text";

/**
 * Super Admin: one person's AI Thesis Agent access (Admin → Users → actions). Grant works without a payment;
 * revoke keeps their theses, read-only. The server checks and audits both.
 */
export function ThesisAccessDialog({
  user,
  onClose,
  onDone,
}: {
  user: { id: string; full_name: string; email: string };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const a = tx.admin;
  const [row, setRow] = useState<AdminThesisAccess | null>(null);
  const [active, setActive] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisAdminApi
      .user(user.id)
      .then((d) => {
        if (!alive) return;
        setRow(d.access);
        setActive(d.has_access);
      })
      .catch((e) => alive && setError(errorText(e, tx.errors.load)));
    return () => {
      alive = false;
    };
  }, [user.id, tx.errors.load]);

  const how = row ? a.source[row.source] : "";
  const status = active === null ? "…" : active ? a.cardActive(how) : row ? a.cardRevoked : a.cardNone;

  async function submit() {
    setPending(true);
    setError(null);
    try {
      if (active) await thesisAdminApi.revoke(user.id, reason);
      else await thesisAdminApi.grant(user.id, reason);
      onDone(`${a.card}: ${active ? a.revoked : a.active} — ${user.full_name}`);
    } catch (e) {
      setError(errorText(e, tx.errors.generic));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={a.card}
      subtitle={`${user.full_name} · ${user.email}`}
      error={error}
      pending={pending}
      danger={!!active}
      confirmLabel={active ? a.revoke : a.grant}
      cancelLabel={a.cancel}
      pendingLabel="…"
      confirmDisabled={active === null}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="flex items-center gap-2 text-sm">
          <Badge tone={active ? "green" : row ? "red" : "gray"}>{status}</Badge>
        </p>
        {active && <p className="text-sm text-muted">{a.confirmRevoke(user.full_name)}</p>}
        <TextArea label={a.reason} value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Dialog>
  );
}
