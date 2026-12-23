"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, Field, errorText, type Tone } from "@/components/admin/AdminKit";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, ErrorNote, buttonClass } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import { affiliationApi, type Affiliation, type MemberStatus } from "@/lib/members-api";

const STATUS_TONE: Record<MemberStatus, Tone> = { pending: "amber", active: "green", rejected: "red", removed: "gray" };
const JOINERS = ["student", "researcher", "lecturer"];

/**
 * A student or lecturer links their own account to their university: university email -> 6-digit code ->
 * a join request the university admin approves (backend/institutions/affiliation.py). Email alone never
 * makes anyone a lecturer: the role comes with the university's approval.
 */
export default function AffiliationPage() {
  const { user, refresh } = useAuth();
  const { locale } = useLocale();
  const a = KINDS_TEXT[locale].affiliation;
  const roles = KINDS_TEXT[locale].admin.roles;
  const [current, setCurrent] = useState<Affiliation | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ email: string; name: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "confirm" | "withdraw" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(false);

  const load = useCallback(() => {
    affiliationApi
      .get()
      .then((d) => setCurrent(d.affiliation))
      .catch((e) => {
        setCurrent(null);
        setError(errorText(e, a.notAvailable));
      });
  }, [a.notAvailable]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  if (!user) return null;
  const allowed = JOINERS.includes(user.role);
  const lecturer = user.signup_type === "lecturer" || user.role === "lecturer";

  async function run(kind: "send" | "confirm" | "withdraw", fn: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, a.notAvailable));
    } finally {
      setBusy(null);
    }
  }

  const sendCode = (to: string) =>
    run("send", async () => {
      const d = await affiliationApi.sendCode(to.trim());
      setSent({ email: to.trim(), name: d.institution.name });
      setCode("");
    });

  const confirm = () =>
    run("confirm", async () => {
      if (!sent) return;
      const d = await affiliationApi.confirm(sent.email, code.trim());
      setCurrent(d.affiliation);
      setSent(null);
      setRetry(false);
      await refresh();
    });

  const withdraw = () =>
    run("withdraw", async () => {
      const d = await affiliationApi.withdraw();
      setCurrent(d.affiliation);
      await refresh();
    });

  // Pending, linked or refused: the status card (a refused request can be sent again).
  const showStatus = current && current.status !== "removed" && !(current.status === "rejected" && retry);
  const roleName = (r: string) => (r in roles ? roles[r as keyof typeof roles] : r);

  return (
    <div className="mx-auto max-w-[720px] px-4 py-10 sm:px-8 sm:py-14">
      <PageHeader eyebrow={a.eyebrow} title={a.title} subtitle={a.subtitle} />

      <div className="mt-8 space-y-4">
        {!allowed && (
          <Card className="p-6">
            <p className="text-sm">{a.notAvailable}</p>
            <Link href="/dashboard" className={buttonClass("outline", "md", "mt-4")}>
              {a.back}
            </Link>
          </Card>
        )}

        {allowed && current === undefined && <div aria-hidden className="h-40 animate-pulse rounded-xl bg-soft" />}

        {allowed && showStatus && current && (
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl">{current.institution.name}</h2>
              <Badge tone={STATUS_TONE[current.status]}>{a.status[current.status]}</Badge>
            </div>
            <p className="mt-3 text-sm leading-relaxed">
              {current.status === "pending" && a.pendingText(current.institution.name)}
              {current.status === "active" && a.activeText(current.institution.name, roleName(current.role))}
              {current.status === "rejected" && a.rejectedText(current.institution.name)}
            </p>
            {current.status === "rejected" && current.note && (
              <p className="mt-2 text-sm">
                <span className="font-medium">{a.reason}:</span> {current.note}
              </p>
            )}
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              {current.verified_email && (
                <div>
                  <dt className="text-muted">{a.verifiedEmail}</dt>
                  <dd dir="ltr" className="text-start font-medium">
                    {current.verified_email}
                  </dd>
                </div>
              )}
              {current.department && (
                <div>
                  <dt className="text-muted">{a.department}</dt>
                  <dd className="font-medium">{current.department}</dd>
                </div>
              )}
            </dl>
            <div className="mt-5 flex flex-wrap gap-3">
              {current.status === "pending" && (
                <Button variant="outline" onClick={withdraw} disabled={busy !== null}>
                  {busy === "withdraw" ? a.withdrawing : a.withdraw}
                </Button>
              )}
              {current.status === "rejected" && <Button onClick={() => setRetry(true)}>{a.tryAgain}</Button>}
              <Link href="/dashboard" className={buttonClass("ghost")}>
                {a.back}
              </Link>
            </div>
          </Card>
        )}

        {allowed && current !== undefined && !showStatus && (
          <Card className="p-6">
            {lecturer && <p className="mb-4 rounded-lg bg-tint/60 px-3.5 py-2.5 text-sm">{a.lecturerNote}</p>}
            {!sent ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (email.trim()) sendCode(email);
                }}
                className="space-y-4"
              >
                <Field
                  label={a.email}
                  hint={a.emailHint}
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  maxLength={254}
                />
                <Button type="submit" disabled={busy !== null || !email.trim()}>
                  {busy === "send" ? a.sending : a.send}
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (code.trim()) confirm();
                }}
                className="space-y-4"
              >
                <p role="status" className="text-sm leading-relaxed">
                  {a.codeSent(sent.email, sent.name)}
                </p>
                <Field
                  label={a.code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                />
                <div className="flex flex-wrap gap-3">
                  <Button type="submit" disabled={busy !== null || code.length !== 6}>
                    {busy === "confirm" ? a.confirming : a.confirm}
                  </Button>
                  <Button variant="outline" onClick={() => sendCode(sent.email)} disabled={busy !== null}>
                    {busy === "send" ? a.sending : a.resend}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSent(null);
                      setError(null);
                    }}
                    disabled={busy !== null}
                  >
                    {a.changeEmail}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        )}

        <ErrorNote message={error} />
      </div>
    </div>
  );
}
