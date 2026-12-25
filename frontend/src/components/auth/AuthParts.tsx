"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { afterSignIn } from "@/lib/chat";
import { useLocale } from "@/lib/locale";

/** OAuth client ID from Google Cloud Console (public). Empty: the Google button explains it is unavailable. */
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

interface TokenResponse {
  access_token?: string;
  error?: string;
}
interface TokenClient {
  requestAccessToken(options?: { prompt?: string }): void;
}
interface GoogleOAuth2 {
  initTokenClient(options: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type: string }) => void;
  }): TokenClient;
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } };
  }
}

let gisScript: Promise<void> | null = null;
/** Google Identity Services, loaded once and only on the pages that show the button. */
function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gisScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisScript = null;
      reject(new Error("Google script did not load"));
    };
    document.head.appendChild(s);
  });
  return gisScript;
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

/**
 * "Continue with Google": a plain button (no account shown on it). A click opens Google's account chooser;
 * the access token Google returns signs in or creates a Free account (POST auth/google; a new account gets a
 * welcome email), then it goes on like the email sign-in. `onBusy(true)` keeps the page's form during the redirect.
 */
export function OAuthButtons({ onBusy }: { onBusy?: (busy: boolean) => void }) {
  const { t, locale } = useLocale();
  const { googleSignIn } = useAuth();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const client = useRef<TokenClient | null>(null);

  async function signIn(accessToken: string) {
    setNote(null);
    setPending(true);
    onBusy?.(true);
    try {
      const me = await googleSignIn(accessToken, locale);
      router.replace(afterSignIn(me));
    } catch (err) {
      onBusy?.(false);
      setPending(false);
      setNote(
        err instanceof ApiError && err.status === 403 && /super admin/i.test(err.message)
          ? t.auth.googleAdmin
          : err instanceof ApiError && err.status === 503
            ? t.auth.googleUnavailable
            : err instanceof ApiError && err.status === 403
              ? err.message
              : t.auth.googleError,
      );
    }
  }
  // Google calls back long after the render that set it up: always reach the latest signIn.
  const latest = useRef(signIn);
  useEffect(() => {
    latest.current = signIn;
  });

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    loadGoogle()
      .then(() => {
        const oauth2 = window.google?.accounts.oauth2;
        if (cancelled || !oauth2) return;
        client.current = oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: "openid email profile",
          prompt: "select_account",
          // No token (the person said no on Google's screen): nothing to report.
          callback: (r) => r.access_token && latest.current(r.access_token),
        });
      })
      .catch(() => {
        client.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function onGoogle() {
    setNote(null);
    // Opened straight from the click, so the browser does not block Google's window.
    if (client.current) client.current.requestAccessToken({ prompt: "select_account" });
    else setNote(t.auth.googleUnavailable);
  }

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={onGoogle}
        disabled={pending}
        aria-busy={pending}
        className={buttonClass("outline", "md", "w-full disabled:opacity-60")}
      >
        <GoogleMark />
        {t.auth.google}
      </button>
      {note && (
        <p role="status" className="rounded-lg bg-highlight/40 px-3.5 py-2.5 text-sm">
          {note}
        </p>
      )}
    </div>
  );
}

export function OrDivider() {
  const { t } = useLocale();
  return (
    <div className="my-6 flex items-center gap-3 text-xs tracking-wider text-muted uppercase">
      <span className="h-px flex-1 bg-line" />
      {t.auth.or}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** "By continuing, you agree to the {terms} and {privacy}." with both parts as links. */
export function LegalNote() {
  const { t } = useLocale();
  const parts = t.auth.legal.split(/(\{terms\}|\{privacy\})/);
  return (
    <p className="mt-6 text-center text-xs leading-relaxed text-muted">
      {parts.map((part, i) =>
        part === "{terms}" ? (
          <Link key={i} href="/terms" className="underline underline-offset-2 hover:text-primary">
            {t.auth.terms}
          </Link>
        ) : part === "{privacy}" ? (
          <Link key={i} href="/privacy" className="underline underline-offset-2 hover:text-primary">
            {t.auth.privacy}
          </Link>
        ) : (
          part
        ),
      )}
    </p>
  );
}
