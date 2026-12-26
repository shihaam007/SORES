"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { OtpBoxes, emptyCode } from "@/components/auth/OtpBoxes";
import { SignedInNotice } from "@/components/auth/SignedInNotice";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { isLoginChallenge, useAuth, type LoginChallenge } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { useLocale } from "@/lib/locale";

/** The webmail of a known provider, from the masked address ("s***@gmail.com"), for the "Open Gmail" link. */
function mailbox(emailHint: string): { name: string; url: string } | null {
  const domain = emailHint.split("@")[1]?.toLowerCase() ?? "";
  if (domain === "gmail.com" || domain === "googlemail.com") return { name: "Gmail", url: "https://mail.google.com/" };
  if (["outlook.com", "hotmail.com", "live.com", "msn.com"].includes(domain))
    return { name: "Outlook", url: "https://outlook.live.com/mail/" };
  if (domain.startsWith("yahoo.")) return { name: "Yahoo Mail", url: "https://mail.yahoo.com/" };
  if (domain === "icloud.com" || domain === "me.com") return { name: "iCloud Mail", url: "https://www.icloud.com/mail" };
  return null;
}

export default function LoginPage() {
  const { login, verifyLoginCode, resendLoginCode, user } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  // Super Admin: step 2, the code sent to the email.
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState<string[]>(emptyCode);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  function codeError(err: unknown) {
    if (err instanceof ApiError && err.status === 401) return t.auth.otpInvalid;
    if (err instanceof ApiError && err.status === 503) return t.auth.otpUnavailable;
    return err instanceof Error ? err.message : t.common.error;
  }

  async function verify(value: string) {
    if (!challenge || pending || value.length !== 6) return;
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      setSuccess(true);
      const me = await verifyLoginCode(challenge.challenge, value);
      setTimeout(() => router.replace(afterSignIn(me)), 600);
    } catch (err) {
      setSuccess(false);
      setError(codeError(err));
      setCode(emptyCode()); // start again from the first box
    } finally {
      setPending(false);
    }
  }

  async function onResend() {
    if (!challenge) return;
    setError(null);
    setNotice(null);
    try {
      const next = await resendLoginCode(challenge.challenge);
      setChallenge(next);
      setResendIn(next.resend_in);
      setCode(emptyCode());
      setNotice(t.auth.otpResent);
    } catch (err) {
      setError(codeError(err));
    }
  }

  function startOver() {
    setChallenge(null);
    setCode(emptyCode());
    setHelp(false);
    setError(null);
    setNotice(null);
    setSuccess(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      setSuccess(true);
      const res = await login(String(form.get("email")).trim(), String(form.get("password")));
      if (isLoginChallenge(res)) {
        setSuccess(false);
        setCode(emptyCode());
        setChallenge(res);
        setResendIn(res.resend_in);
        return;
      }
      setTimeout(() => router.replace(afterSignIn(res)), 600);
    } catch (err) {
      setSuccess(false);
      setError(
        err instanceof ApiError && err.status === 401
          ? t.auth.invalid
          : err instanceof Error
            ? err.message
            : t.common.error,
      );
    } finally {
      setPending(false);
    }
  }

  // Still signed in: offer to continue or sign out first (switch account) instead of redirecting.
  if (user && !success) return <SignedInNotice mode="login" />;

  if (challenge) {
    const mail = mailbox(challenge.email_hint);
    const complete = code.every(Boolean);
    const busy = pending || (success && !error);
    return (
      <>
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setHelp((h) => !h)}
            aria-label={t.auth.otpHelpLabel}
            aria-expanded={help}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f1f3fb] text-sm font-semibold text-muted transition hover:bg-highlight hover:text-primary"
          >
            ?
          </button>
          <h1 className="text-center font-display text-[19px] leading-tight sm:text-[22px]">{t.auth.otpTitle}</h1>
          <button
            type="button"
            onClick={startOver}
            aria-label={t.auth.otpBack}
            title={t.auth.otpBack}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f1f3fb] text-muted transition hover:bg-highlight hover:text-primary"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {help && <p className="mt-4 rounded-xl bg-highlight/40 px-4 py-3 text-sm leading-relaxed">{t.auth.otpHelp}</p>}

        <p className="mt-5 text-center text-sm leading-relaxed text-muted">
          {t.auth.otpSentTo}{" "}
          <span dir="ltr" className="font-semibold text-primary">
            {challenge.email_hint}
          </span>
          <br />
          {t.auth.otpExpires}
        </p>

        {mail && (
          <div className="mt-4 flex justify-center">
            <a
              href={mail.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-primary shadow-sm transition hover:bg-highlight/30"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-4 text-primary-hover" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M3.5 6.5l8.5 6 8.5-6" />
              </svg>
              {t.auth.otpOpenMail(mail.name)}
              <span aria-hidden className="text-muted">↗</span>
            </a>
          </div>
        )}

        <form onSubmit={(e) => (e.preventDefault(), verify(code.join("")))} className="mt-7">
          <OtpBoxes
            value={code}
            onChange={(next) => {
              setCode(next);
              if (error) setError(null);
            }}
            onComplete={verify}
            label={t.auth.otpCode}
            invalid={Boolean(error)}
            disabled={busy}
          />

          <div className="mt-5 space-y-3">
            <ErrorNote message={error} />
            {notice && !error && (
              <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                {notice}
              </p>
            )}
            {success && !error && !pending && (
              <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                {t.auth.signInSuccess}
              </p>
            )}
          </div>

          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={onResend}
              disabled={resendIn > 0 || busy}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-hover transition hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 12a8 8 0 1 1-2.34-5.66" />
                <path d="M20 4v5h-5" />
              </svg>
              {resendIn > 0 ? t.auth.otpResendIn(resendIn) : t.auth.otpResend}
            </button>
          </div>

          <Button type="submit" size="lg" disabled={!complete || busy} className="mt-7 w-full rounded-full disabled:bg-highlight disabled:text-primary-hover disabled:opacity-100">
            {pending ? t.auth.otpPending : t.auth.otpSubmit}
          </Button>
        </form>
      </>
    );
  }

  return (
    <>
      <h1 className="text-center font-display text-[32px] leading-[1.1]">{t.auth.signInTitle}</h1>
      <p className="mt-2 text-center text-sm text-muted">{t.auth.signInSubtitle}</p>

      <div className="mt-8">
        <OAuthButtons onBusy={setSuccess} />
      </div>
      <OrDivider />

      <form onSubmit={onSubmit} className="space-y-4">
        <Input label={t.auth.email} id="email" name="email" type="email" autoComplete="email" dir="ltr" required />
        <PasswordInput
          label={t.auth.password}
          showLabel={t.auth.showPassword}
          hideLabel={t.auth.hidePassword}
          id="password"
          name="password"
          autoComplete="current-password"
          dir="ltr"
          required
        />
        <ErrorNote message={error} />
        {success && !error && !pending && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {t.auth.signInSuccess}
          </p>
        )}
        <Button type="submit" size="lg" disabled={pending || (success && !error)} className="w-full">
          {pending ? t.auth.signInPending : t.auth.signInSubmit}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t.auth.noAccount}{" "}
        <Link href="/register" className="font-medium text-primary underline-offset-2 hover:text-primary-hover hover:underline">
          {t.auth.signUpLink}
        </Link>
      </p>
      <LegalNote />
    </>
  );
}
