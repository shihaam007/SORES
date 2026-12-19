"use client";

import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";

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

/** Google / GitHub buttons. OAuth is not wired up yet, so they explain that instead of failing silently. */
export function OAuthButtons() {
  const { t } = useLocale();
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={() => setNote(t.auth.oauthSoon("Google"))}
        className={buttonClass("outline", "md", "w-full")}
      >
        <GoogleMark />
        {t.auth.google}
      </button>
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
