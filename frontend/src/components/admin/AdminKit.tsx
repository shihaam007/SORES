"use client";

// Small shared pieces for the admin pages: dialog, select, textarea, badge, pager, notices.

import { useEffect, useId } from "react";
import { Button, ErrorNote } from "@/components/ui";

const fieldClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight disabled:bg-soft disabled:text-muted";

export function Select({
  label,
  hint,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-medium text-primary">{label}</span>
      <select id={id} className={fieldClass} {...props}>
        {children}
      </select>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function TextArea({
  label,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-medium text-primary">{label}</span>
      <textarea id={id} rows={3} maxLength={500} className={fieldClass} {...props} />
    </label>
  );
}

export function Field({
  label,
  hint,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-medium text-primary">{label}</span>
      <input id={id} className={fieldClass} {...props} />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const TONES = {
  green: "bg-green-100 text-green-800",
  amber: "bg-amber-100 text-amber-900",
  red: "bg-red-100 text-red-800",
  gray: "bg-gray-200 text-gray-700",
  blue: "bg-sky-100 text-sky-800",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export const SUB_TONE: Record<string, Tone> = {
  trial: "blue",
  pending_payment: "amber",
  pending_verification: "amber",
  active: "green",
  rejected: "red",
  suspended: "amber",
  expired: "gray",
  cancelled: "red",
};
export const PAY_TONE: Record<string, Tone> = { pending: "amber", paid: "green", failed: "red", refunded: "gray", cancelled: "gray" };
export const INST_TONE: Record<string, Tone> = { pending: "amber", approved: "green", rejected: "red", suspended: "red" };

export function Notice({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-800">
      {message}
    </p>
  );
}

export function Pager({
  page,
  count,
  pageSize,
  onPage,
  labels,
}: {
  page: number;
  count: number;
  pageSize: number;
  onPage: (p: number) => void;
  labels: { prev: string; next: string; page: (p: number, total: number) => string };
}) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between">
      <Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {labels.prev}
      </Button>
      <span className="text-sm text-muted">{labels.page(page, pages)}</span>
      <Button variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {labels.next}
      </Button>
    </div>
  );
}

/** Modal form. Esc and the backdrop close it unless a request is running. */
export function Dialog({
  title,
  subtitle,
  body,
  children,
  error,
  pending,
  danger,
  wide,
  confirmLabel,
  cancelLabel,
  pendingLabel,
  confirmDisabled,
  onSubmit,
  onClose,
}: {
  title: string;
  subtitle?: string;
  body?: string;
  children?: React.ReactNode;
  error: string | null;
  pending: boolean;
  danger?: boolean;
  wide?: boolean;
  confirmLabel: string;
  cancelLabel: string;
  pendingLabel: string;
  confirmDisabled?: boolean;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4">
      <button
        type="button"
        aria-label={cancelLabel}
        onClick={() => !pending && onClose()}
        className="fixed inset-0 bg-primary/40"
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className={`relative my-8 w-full rounded-xl border border-line bg-white p-6 shadow-soft ${wide ? "max-w-2xl" : "max-w-md"}`}
      >
        <h2 id={titleId} className="font-display text-xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-sm text-muted" dir="ltr">
            {subtitle}
          </p>
        )}
        {body && <p className="mt-4 text-sm">{body}</p>}
        {children && <div className="mt-4 space-y-4">{children}</div>}
        <div className="mt-4">
          <ErrorNote message={error} />
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            disabled={pending || confirmDisabled}
            className={danger ? "bg-red-700! hover:bg-red-800!" : ""}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Runs an async action with pending/error state; used by every dialog. */
export function errorText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}
