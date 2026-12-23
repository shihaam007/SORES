"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon, TrashIcon } from "@/components/icons";
import type { FormsText } from "@/lib/forms-text";

export function DeleteToast({ title, t, busy, cancel, confirm }: {
  title: string; t: FormsText; busy: boolean; cancel: () => void; confirm: () => void;
}) {
  const safe = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    safe.current?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (!busy && e.key === "Escape") cancel();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [busy, cancel]);

  return createPortal(
    <div role="dialog" aria-labelledby="delete-form-name" aria-describedby="delete-form-info"
      className="step-enter fixed end-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] flex w-[min(22rem,calc(100vw-1.5rem))] gap-3 rounded-2xl border border-line bg-white p-4 text-primary shadow-[0_8px_36px_#162c6626] sm:end-6 sm:bottom-6">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600"><TrashIcon className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="delete-form-name" className="text-sm font-semibold">{t.settings.dangerZone}</h2>
        <p dir="auto" title={title} className="mt-1 truncate text-sm font-medium">{title}</p>
        <p id="delete-form-info" className="mt-1 text-xs leading-5 text-muted">{t.settings.deleteHelp}</p>
        <div className="mt-3 flex justify-end gap-2 text-sm font-medium">
          <button type="button" ref={safe} disabled={busy} onClick={cancel} className="rounded-lg px-3 py-2 hover:bg-soft focus-visible:ring-2 focus-visible:ring-accent">{t.common.cancel}</button>
          <button type="button" disabled={busy} onClick={confirm} className="rounded-lg bg-rose-600 px-4 py-2 text-white hover:bg-rose-700 disabled:opacity-60">{busy ? t.common.loading : t.common.delete}</button>
        </div>
      </div>
    </div>, document.body);
}

export function DeletedToast({ t, close }: { t: FormsText; close: () => void }) {
  useEffect(() => {
    const timer = setTimeout(close, 3200);
    return () => clearTimeout(timer);
  }, [close]);
  return createPortal(<div role="status" className="step-enter fixed end-4 bottom-5 z-[100] flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-primary shadow-lift">
    <span className="grid size-7 place-items-center rounded-full bg-emerald-50 text-emerald-700"><CheckIcon className="size-4" /></span>
    {t.settings.deleted}
    <button type="button" aria-label={t.common.close} className="rounded-lg p-2 text-muted hover:bg-soft" onClick={close}><CloseIcon className="size-4" /></button>
  </div>, document.body);
}
