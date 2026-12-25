"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LegalNote, OAuthButtons, OrDivider } from "@/components/auth/AuthParts";
import { SignedInNotice } from "@/components/auth/SignedInNotice";
import { Button, ErrorNote, Input, PasswordInput } from "@/components/ui";
import { ApiError, type User } from "@/lib/api";
import { isLoginChallenge, useAuth, type LoginChallenge } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { useLocale } from "@/lib/locale";

// WhatsApp number (optional): international format, as on the sign-up page.
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;
const cleanPhone = (v: string) => v.trim().replace(/[\s\-().]/g, "").replace(/^00/, "+");

export default function LoginPage() {
  const { login, verifyLoginCode, resendLoginCode, user, updateProfile } = useAuth();
  // WhatsApp number typed on the sign-in form, saved once signed in (also after the admin email code).
  const pendingPhone = useRef("");
  const savePhone = (me: User) => {
    const phone = pendingPhone.current;
    // Signing in still works if this fails.
    return phone && phone !== me.phone ? updateProfile({ phone }).catch(() => me) : Promise.resolve(me);
  };
  const { t } = useLocale();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  // Super Admin: step 2, the code sent to the email.
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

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

  async function onVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!challenge) return;
    const form = new FormData(e.currentTarget);
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      setSuccess(true);
      const me = await savePhone(await verifyLoginCode(challenge.challenge, String(form.get("code")).replace(/\s/g, "")));
      setTimeout(() => router.replace(afterSignIn(me)), 600);
    } catch (err) {
      setSuccess(false);
      setError(codeError(err));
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
      setNotice(t.auth.otpResent);
    } catch (err) {
      setError(codeError(err));
    }
  }

  function startOver() {
    setChallenge(null);
    setError(null);
    setNotice(null);
    setSuccess(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phoneRaw = String(form.get("phone") ?? "").trim();
    const phone = phoneRaw ? cleanPhone(phoneRaw) : "";
    if (phone && !PHONE_RE.test(phone)) {
      setError(t.auth.whatsappInvalid);
      return;
    }
    setError(null);
    setPending(true);
    try {
      setSuccess(true);
      pendingPhone.current = phone;
      const res = await login(String(form.get("email")).trim(), String(form.get("password")));
      if (isLoginChallenge(res)) {
        setSuccess(false);
        setChallenge(res);
        setResendIn(res.resend_in);
        return;
      }
      const me = await savePhone(res);
      setTimeout(() => router.replace(afterSignIn(me)), 600);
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
    return (
      <>
        <h1 className="text-center font-display text-[32px] leading-[1.1]">{t.auth.otpTitle}</h1>
        <p className="mt-2 text-center text-sm text-muted">{t.auth.otpSubtitle(challenge.email_hint)}</p>

        <form onSubmit={onVerify} className="mt-8 space-y-4">
          <Input
            label={t.auth.otpCode}
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            placeholder="123456"
            dir="ltr"
            autoFocus
            required
            className="text-center font-mono text-2xl tracking-[0.5em]"
          />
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
          <Button type="submit" size="lg" disabled={pending || (success && !error)} className="w-full">
            {pending ? t.auth.otpPending : t.auth.otpSubmit}
          </Button>
        </form>

        <div className="mt-6 flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={startOver}
            className="font-medium text-muted underline-offset-2 hover:text-primary hover:underline"
          >
            {t.auth.otpBack}
          </button>
          <button
            type="button"
            onClick={onResend}
            disabled={resendIn > 0}
            className="font-medium text-primary underline-offset-2 hover:text-primary-hover hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
          >
            {resendIn > 0 ? t.auth.otpResendIn(resendIn) : t.auth.otpResend}
          </button>
        </div>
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
        <div>
          <Input label={t.auth.whatsapp} id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+252 61 234 5678" dir="ltr" aria-describedby="phone-hint" />
          <p id="phone-hint" className="mt-1.5 text-xs text-muted">{t.auth.whatsappHint}</p>
        </div>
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
