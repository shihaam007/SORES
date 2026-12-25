"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, MenuIcon } from "@/components/icons";
import { Logo } from "@/components/Logo";
import type { AnswerValue, FileAnswer, Question, Screening, Section } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import { gpsPoint } from "./QuestionField";

/** The respondent page's controls, the bottom bar and the print view (KoboToolbox / Enketo style). */

function PrinterIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M7 9V3.5h10V9M7 17.5H5a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2" />
      <path d="M7 14h10v6.5H7z" />
    </svg>
  );
}

export interface SectionItem {
  id: string;
  label: string;
  /** On the path the current answers lead through (others cannot be opened). */
  onPath: boolean;
  current: boolean;
}

/** Print + Sections menu, shown at the end of the page header. */
export function RespondentToolbar({
  items,
  onJump,
  onClear,
  t,
}: {
  items: SectionItem[];
  onJump: (id: string) => void;
  onClear: () => void;
  t: FormsText;
}) {
  const r = t.respond;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => window.print()}
        aria-label={r.print}
        title={r.print}
        className="grid size-9 place-items-center rounded-lg text-primary transition-colors hover:bg-soft"
      >
        <PrinterIcon className="size-[19px]" />
      </button>
      <div ref={box} className="relative">
        <button
          ref={button}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-primary transition-colors hover:bg-soft"
        >
          <MenuIcon className="size-[18px]" />
          <span className="hidden sm:inline">{r.sections}</span>
        </button>
        {open && (
          <div
            role="menu"
            aria-label={r.sections}
            className="absolute end-0 top-full z-40 mt-1.5 max-h-[70vh] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-lift"
          >
            <button type="button" role="menuitem" className={item} onClick={pick(() => window.scrollTo({ top: 0, behavior: "smooth" }))}>
              <span aria-hidden className="w-5 text-center text-muted">
                ↑
              </span>
              {r.top}
            </button>
            <div className="my-1 border-t border-line" />
            {items.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="menuitem"
                disabled={!s.onPath}
                aria-current={s.current ? "step" : undefined}
                className={`${item} ${s.current ? "bg-soft font-semibold" : ""}`}
                onClick={pick(() => onJump(s.id))}
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--form-accent)_12%,white)] text-[11px] font-bold text-[var(--form-accent)]">
                  {s.current ? <CheckIcon className="size-3" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate" dir="auto">
                    {s.label}
                  </span>
                  {!s.onPath && <span className="block text-xs text-muted">{r.offPath}</span>}
                </span>
              </button>
            ))}
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={pick(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }))}
            >
              <span aria-hidden className="w-5 text-center text-muted">
                ↓
              </span>
              {r.bottom}
            </button>
            <button type="button" role="menuitem" className={`${item} text-red-700`} onClick={pick(onClear)}>
              <span aria-hidden className="w-5" />
              {t.public.clear}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Bottom navigation: Back / Next (Submit on the last section), Return to beginning, Go to end. */
export function BottomNav({
  isFirst,
  isLast,
  step,
  total,
  showProgress,
  primaryLabel,
  primaryDisabled,
  onBack,
  onPrimary,
  onBeginning,
  onEnd,
  t,
}: {
  isFirst: boolean;
  isLast: boolean;
  step: number;
  total: number;
  showProgress: boolean;
  primaryLabel: string;
  primaryDisabled: boolean;
  onBack: () => void;
  onPrimary: () => void;
  onBeginning: () => void;
  onEnd: () => void;
  t: FormsText;
}) {
  const r = t.respond;
  const link = "rounded-md px-2 py-1 font-medium text-[var(--form-accent)] transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60 disabled:hover:bg-transparent";
  return (
    <nav aria-label={r.sections} className="sticky bottom-0 z-20 -mx-4 mt-4 border-t border-line bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-t-xl sm:border-x sm:px-5">
      {showProgress && total > 1 && (
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step} aria-label={r.sectionOf(step, total)}>
          <div className="h-full rounded-full bg-[var(--form-accent)] transition-[width] duration-300" style={{ width: `${(step / total) * 100}%` }} />
        </div>
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={isFirst}
          className="shrink-0 rounded-lg border border-line bg-white px-4 py-2.5 sm:px-5 text-sm font-medium text-[var(--form-accent)] transition-colors hover:bg-soft disabled:invisible"
        >
          {t.public.back}
        </button>
        <span className="min-w-0 flex-1 truncate text-center text-xs text-muted tabular-nums">{total > 1 ? r.sectionOf(step, total) : ""}</span>
        <button
          type="button"
          onClick={onPrimary}
          disabled={primaryDisabled}
          className="shrink-0 rounded-lg bg-[var(--form-accent)] px-5 py-2.5 sm:px-6 text-sm font-semibold text-white shadow-soft transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {primaryLabel}
        </button>
      </div>
      {total > 1 && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
          <button type="button" onClick={onBeginning} disabled={isFirst} className={link}>
            {r.beginning}
          </button>
          <span aria-hidden className="text-line">
            |
          </span>
          <button type="button" onClick={onEnd} disabled={isLast} className={link}>
            {r.end}
          </button>
        </div>
      )}
    </nav>
  );
}

// ------------------------------------------------------------------ print / save as PDF

function Choices({ items, picked }: { items: { id: string; label: string }[]; picked: (id: string) => boolean }) {
  return (
    <ul className="mt-1.5 space-y-0.5">
      {items.map((c) => (
        <li key={c.id} className="flex gap-2" dir="auto">
          <span aria-hidden className="font-mono">
            {picked(c.id) ? "☒" : "☐"}
          </span>
          <span className={picked(c.id) ? "font-semibold" : ""}>{c.label}</span>
        </li>
      ))}
    </ul>
  );
}

function PrintAnswer({ q, v, files }: { q: Question; v: AnswerValue | undefined; files: File[] }) {
  const line = (text: string) => (
    <p className="mt-1.5 min-h-[1.6em] border-b border-dotted border-gray-500 pb-0.5 whitespace-pre-wrap" dir="auto">
      {text}
    </p>
  );
  switch (q.type) {
    case "multiple_choice":
    case "dropdown":
      return <Choices items={q.options.choices ?? []} picked={(id) => v === id} />;
    case "checkboxes":
      return <Choices items={q.options.choices ?? []} picked={(id) => Array.isArray(v) && (v as string[]).includes(id)} />;
    case "linear_scale": {
      const min = q.options.min ?? 1;
      const max = q.options.max ?? 5;
      return (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          {q.options.min_label && <span className="text-sm">{q.options.min_label}</span>}
          {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
            <span key={n} className={`inline-grid size-7 place-items-center rounded-full border ${v === n ? "border-black bg-black font-bold text-white" : "border-gray-500"}`}>
              {n}
            </span>
          ))}
          {q.options.max_label && <span className="text-sm">{q.options.max_label}</span>}
        </p>
      );
    }
    case "grid": {
      const picked = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, string | string[]>;
      return (
        <table className="mt-1.5 w-full border-collapse text-sm">
          <thead>
            <tr>
              <th />
              {(q.options.columns ?? []).map((c) => (
                <th key={c.id} className="border border-gray-400 px-1.5 py-1 font-medium" dir="auto">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(q.options.rows ?? []).map((row) => (
              <tr key={row.id}>
                <th className="border border-gray-400 px-1.5 py-1 text-start font-normal" dir="auto">
                  {row.label}
                </th>
                {(q.options.columns ?? []).map((c) => {
                  const cell = picked[row.id];
                  const on = Array.isArray(cell) ? cell.includes(c.id) : cell === c.id;
                  return (
                    <td key={c.id} className="border border-gray-400 text-center font-mono">
                      {on ? "☒" : "☐"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case "file_upload":
      return line([...(Array.isArray(v) ? (v as FileAnswer[]).map((f) => f.name) : []), ...files.map((f) => f.name)].join(", "));
    case "gps": {
      const p = gpsPoint(v);
      return line(p ? `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}${p.accuracy !== undefined ? ` (±${Math.round(p.accuracy)} m)` : ""}` : "");
    }
    default:
      return line(v === undefined || v === null ? "" : String(v));
  }
}

/** Only in print (and Save as PDF): every section with its questions and the answers given so far. */
export function PrintView({
  title,
  description,
  sections,
  hidden,
  numbers,
  answers,
  files,
  email,
  screening,
  t,
}: {
  title: string;
  description: string;
  sections: Section[];
  hidden: Set<string>;
  numbers: Map<string, number>;
  answers: Record<string, AnswerValue>;
  files: Record<string, File[]>;
  email: string;
  screening?: Screening;
  t: FormsText;
}) {
  const r = t.respond;
  const [printedAt, setPrintedAt] = useState("");
  useEffect(() => {
    const stamp = () => setPrintedAt(new Date().toLocaleString());
    stamp();
    window.addEventListener("beforeprint", stamp);
    return () => window.removeEventListener("beforeprint", stamp);
  }, []);
  return (
    <div className="hidden text-[11.5pt] leading-snug text-black print:block">
      <style>{"@page { margin: 14mm 14mm 16mm; } @media print { html, body { background: #fff !important; } }"}</style>
      <header className="mb-5 flex items-center justify-between border-b-2 border-black pb-3">
        <Logo />
        <span className="text-xs">{r.printed(printedAt)}</span>
      </header>
      <h1 className="text-[20pt] leading-tight font-bold" dir="auto">
        {title}
      </h1>
      {description && (
        <p className="mt-1.5 whitespace-pre-line" dir="auto">
          {description}
        </p>
      )}
      {(screening || email) && (
        <p className="mt-3 text-[10pt]">
          {screening && `${r.consent}: ${r.yes} · ${r.background}: ${screening.background === "yes" ? r.yes : r.no}`}
          {screening && email && " · "}
          {email && <span dir="ltr">{email}</span>}
        </p>
      )}
      {sections.map((s, si) => {
        const qs = s.questions.filter((q) => !hidden.has(q.id));
        if (!qs.length) return null;
        return (
          <section key={s.id} className="mt-6">
            <h2 className="break-after-avoid border-b border-gray-400 pb-1 text-[14pt] font-semibold" dir="auto">
              {s.title || r.sectionN(si + 1)}
            </h2>
            {s.description && (
              <p className="mt-1 text-[10pt] whitespace-pre-line" dir="auto">
                {s.description}
              </p>
            )}
            {qs.map((q) => (
              <div key={q.id} className="mt-3.5 break-inside-avoid">
                <p className="font-semibold" dir="auto">
                  {numbers.get(q.id)}. {q.label || t.common.untitledQuestion}
                  {q.required && " *"}
                </p>
                {q.help_text && (
                  <p className="text-[9.5pt] text-gray-700" dir="auto">
                    {q.help_text}
                  </p>
                )}
                <PrintAnswer q={q} v={answers[q.id]} files={files[q.id] ?? []} />
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
