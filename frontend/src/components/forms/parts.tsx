"use client";

import { useEffect, useId, useRef } from "react";
import type { FormStatus } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";

/** Field look without a width; add one (w-20, w-auto, …). */
export const fieldBase =
  "rounded-lg border border-line bg-white px-3 py-2 text-sm text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight disabled:bg-soft/60 aria-[invalid=true]:border-red-400";
export const fieldClass = `w-full ${fieldBase}`;

/** Accessible on/off switch (role="switch"). */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  id: idProp,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: React.ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-primary">
          {label}
        </label>
        {description && (
          <div id={`${id}-d`} className="mt-0.5 text-sm text-muted">
            {description}
          </div>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "bg-accent" : "bg-line"
        }`}
      >
        <span
          aria-hidden
          className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[22px] rtl:-translate-x-[22px]" : "translate-x-0.5 rtl:-translate-x-0.5"}`}
        />
      </button>
    </div>
  );
}

export function StatusBadge({ status, t }: { status: FormStatus; t: FormsText }) {
  const tone =
    status === "published"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : status === "closed"
        ? "bg-soft text-muted border-line"
        : "bg-amber-50 text-amber-900 border-amber-200";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}>
      <span aria-hidden className={`size-1.5 rounded-full ${status === "published" ? "bg-emerald-500" : status === "closed" ? "bg-muted" : "bg-amber-500"}`} />
      {t.status[status]}
    </span>
  );
}

/** Tab list with arrow-key navigation (WAI-ARIA tabs). */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  size = "md",
}: {
  tabs: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  size?: "md" | "sm";
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKey(e: React.KeyboardEvent, i: number) {
    const dir = document.documentElement.dir === "rtl" ? -1 : 1;
    let n = -1;
    if (e.key === "ArrowRight") n = i + dir;
    if (e.key === "ArrowLeft") n = i - dir;
    if (e.key === "Home") n = 0;
    if (e.key === "End") n = tabs.length - 1;
    if (n < 0 && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const k = tabs[(n + tabs.length) % tabs.length].key;
    onChange(k);
    refs.current[k]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className={`flex flex-wrap gap-1 ${size === "md" ? "border-b border-line" : "rounded-lg bg-soft p-1"}`}>
      {tabs.map((tab, i) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              refs.current[tab.key] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.key}`}
            aria-selected={active}
            aria-controls={`panel-${tab.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={
              size === "md"
                ? `-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    active ? "border-accent text-accent" : "border-transparent text-muted hover:text-primary"
                  }`
                : `shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
                    active ? "bg-white text-primary shadow-soft" : "text-muted hover:text-primary"
                  }`
            }
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function Dialog({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto ${wide ? "max-w-2xl" : "max-w-lg"} rounded-2xl border border-line bg-surface p-0 text-primary shadow-lift backdrop:bg-ink/50`}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <h2 id={titleId} className="font-display text-xl">
            {title}
          </h2>
          <div className="mt-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  disabled,
  className = "",
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}
