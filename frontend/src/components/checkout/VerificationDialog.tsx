"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { Button, ErrorNote, Input } from "@/components/ui";
import { fieldErrors } from "@/lib/api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";

/**
 * "Verification needed": asked when someone picks a paid plan at academic prices (onboarding and /plan).
 * The SORES team reviews the request; the plan opens once it is paid and verified.
 * onSubmit does the server work and throws an ApiError (field errors shown here) when it is refused.
 */
export function VerificationDialog({
  billed,
  onSubmit,
  onClose,
}: {
  /** e.g. "Billed annually $360". */
  billed: string;
  onSubmit: (body: { institutional_email: string; institution_name: string }) => Promise<void>;
  onClose: () => void;
}) {
  const { locale } = useLocale();
  const t = CHECKOUT_TEXT[locale];
  const d = t.dialog;
  const id = useId();
  const [email, setEmail] = useState("");
  const [institution, setInstitution] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    document.getElementById(`${id}-email`)?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const ready = email.trim().includes("@") && institution.trim().length >= 2;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await onSubmit({ institutional_email: email.trim(), institution_name: institution.trim() });
    } catch (err) {
      setBusy(false);
      const fields = fieldErrors(err);
      setErrors(fields);
      setError(fields.institutional_email || fields.institution_name ? null : err instanceof Error ? err.message : t.errors.generic);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-primary/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        onSubmit={submit}
        className="relative w-full max-w-[620px] rounded-3xl bg-white p-6 shadow-lift sm:p-9"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={d.close}
          className="absolute end-5 top-5 grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-soft hover:text-primary sm:end-7 sm:top-7"
        >
          <CloseIcon className="size-5" />
        </button>
        <h2 id={`${id}-title`} className="pe-10 font-display text-[28px] leading-tight text-primary sm:text-[32px]">
          {d.title}
        </h2>
        <p id={`${id}-body`} className="mt-3 text-muted">
          {d.body}
        </p>

        <div className="mt-6 space-y-5">
          <div>
            <Input
              id={`${id}-email`}
              label={`${t.verify.email} *`}
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              placeholder={d.emailPlaceholder}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors(({ institutional_email: _, ...rest }) => rest);
              }}
              required
              aria-invalid={!!errors.institutional_email}
              aria-describedby={`${id}-email-hint`}
            />
            <p id={`${id}-email-hint`} className={`mt-1.5 text-xs ${errors.institutional_email ? "text-red-700" : "text-muted"}`}>
              {errors.institutional_email ?? t.verify.emailHint}
            </p>
          </div>
          <div>
            <Input
              id={`${id}-institution`}
              label={`${t.verify.institution} *`}
              autoComplete="organization"
              placeholder={t.verify.institutionPlaceholder}
              value={institution}
              onChange={(e) => {
                setInstitution(e.target.value);
                setErrors(({ institution_name: _, ...rest }) => rest);
              }}
              maxLength={200}
              required
              aria-invalid={!!errors.institution_name}
              aria-describedby={errors.institution_name ? `${id}-institution-error` : undefined}
            />
            {errors.institution_name && (
              <p id={`${id}-institution-error`} className="mt-1.5 text-xs text-red-700">
                {errors.institution_name}
              </p>
            )}
          </div>
          <ErrorNote message={error} />
        </div>

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">{billed}</p>
          <div className="flex gap-3">
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy} className="flex-1 sm:flex-none">
              {d.cancel}
            </Button>
            <Button type="submit" size="lg" disabled={!ready || busy} className="flex-1 sm:flex-none">
              {busy ? d.sending : d.submit}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
