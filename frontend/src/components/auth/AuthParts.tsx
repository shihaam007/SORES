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

interface GoogleIdApi {
  initialize(options: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: "popup" }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

let gisScript: Promise<void> | null = null;
/** Google Identity Services, loaded once and only on the pages that show the button. */
function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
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

/** Google's own "Continue with Google" button; calls onCredential with the ID token Google returns. */
function GoogleButton({ onCredential, onUnavailable }: { onCredential: (c: string) => void; onUnavailable: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { locale } = useLocale();
  const callback = useRef(onCredential);
  const unavailable = useRef(onUnavailable);
  useEffect(() => {
    callback.current = onCredential;
    unavailable.current = onUnavailable;
  });

  useEffect(() => {
    let cancelled = false;
    loadGoogle()
      .then(() => {
        const el = ref.current;
        const id = window.google?.accounts.id;
        if (cancelled || !el || !id) return;
        id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => callback.current(r.credential), ux_mode: "popup" });
        el.replaceChildren();
        id.renderButton(el, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          width: Math.min(400, Math.max(200, el.offsetWidth)),
          locale,
        });
      })
      .catch(() => !cancelled && unavailable.current());
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return <div ref={ref} className="flex min-h-[44px] w-full justify-center" />;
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

function GitHubMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]" fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

/**
 * Google / GitHub buttons. Google signs in or creates a Free account (POST auth/google), then goes on like the
 * email sign-in; `onBusy(true)` lets the page keep its form while the redirect happens. GitHub: coming soon.
 */
export function OAuthButtons({ onBusy }: { onBusy?: (busy: boolean) => void }) {
  const { t } = useLocale();
  const { googleSignIn } = useAuth();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [googleReady, setGoogleReady] = useState(Boolean(GOOGLE_CLIENT_ID));
  const [pending, setPending] = useState(false);

  async function onCredential(credential: string) {
    setNote(null);
    setPending(true);
    onBusy?.(true);
    try {
      const me = await googleSignIn(credential);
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

  return (
    <div className="space-y-2.5">
      {googleReady ? (
        <div className={pending ? "pointer-events-none opacity-60" : undefined} aria-busy={pending}>
          <GoogleButton onCredential={onCredential} onUnavailable={() => setGoogleReady(false)} />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNote(t.auth.googleUnavailable)}
          className={buttonClass("outline", "md", "w-full")}
        >
          <GoogleMark />
          {t.auth.google}
        </button>
      )}
      <button
        type="button"
        onClick={() => setNote(t.auth.oauthSoon("GitHub"))}
        className={buttonClass("outline", "md", "w-full")}
      >
        <GitHubMark />
        {t.auth.github}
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
