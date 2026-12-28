"use client";

import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { LOCALES, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

// Each language is named in its own language so anyone can find theirs.
// Flags are SVGs (public/flags, from the MIT-licensed flag-icons set) because
// Windows does not render flag emoji.
const LANGUAGES: Record<Locale, { name: string; flag: string }> = {
  en: { name: "English", flag: "/flags/gb.svg" },
  ar: { name: "العربية", flag: "/flags/sa.svg" },
  so: { name: "Soomaali", flag: "/flags/so.svg" },
};

function Flag({ locale }: { locale: Locale }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static SVGs, no optimisation needed
    <img
      src={LANGUAGES[locale].flag}
      alt=""
      width={20}
      height={15}
      className="h-[15px] w-5 shrink-0 rounded-[3px] object-cover ring-1 ring-black/10"
    />
  );
}

/** `placement="up"` opens the menu above the button (e.g. in a footer). */
/** `compact`: below the sm breakpoint only the flag shows (the name stays in the aria-label). */
/** `flagOnly`: only the flag shows, at every width (the name stays in the aria-label and the menu). */
export function LanguageSwitcher({
  placement = "down",
  compact = false,
  flagOnly = false,
}: { placement?: "down" | "up"; compact?: boolean; flagOnly?: boolean } = {}) {
  const { locale, t, setLocale } = useLocale();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // When the menu opens, focus the current language.
  useEffect(() => {
    if (open) optionRefs.current[LOCALES.indexOf(locale)]?.focus();
  }, [open, locale]);

  function choose(next: Locale) {
    setOpen(false);
    buttonRef.current?.focus();
    if (next === locale) return;
    setLocale(next);
    // Remember the choice on the account too; the UI works even if this fails.
    if (user) api("/me", { method: "PATCH", body: JSON.stringify({ locale: next }) }).catch(() => {});
  }

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const i = optionRefs.current.findIndex((el) => el === document.activeElement);
    const move = (to: number) => {
      e.preventDefault();
      optionRefs.current[(to + LOCALES.length) % LOCALES.length]?.focus();
    };
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(LOCALES.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
      if (e.key === "Escape") buttonRef.current?.focus();
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${t.language.label}: ${LANGUAGES[locale].name}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        title={flagOnly ? LANGUAGES[locale].name : undefined}
        className={`inline-flex items-center ${flagOnly ? "gap-1" : "gap-2"} rounded-lg border border-line bg-white ${compact || flagOnly ? "px-2.5 sm:px-3" : "px-3"} py-2 text-sm font-medium text-primary transition-colors duration-150 hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover`}
      >
        <Flag locale={locale} />
          <span lang={locale} className={flagOnly ? "sr-only" : compact ? "max-sm:sr-only" : "max-[379px]:sr-only"}>{LANGUAGES[locale].name}</span>
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className={`size-4 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          fill="currentColor"
        >
          <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
        </svg>
      </button>

      {open && (
        <ul
          id={menuId}
          role="list"
          aria-label={t.language.label}
          onKeyDown={onMenuKeyDown}
          className={`absolute end-0 z-50 min-w-44 ${placement === "up" ? "bottom-full mb-2" : "top-full mt-2"} rounded-xl border border-line bg-white p-1 shadow-lift`}
        >
          {LOCALES.map((l, i) => {
            const current = l === locale;
            return (
              <li key={l}>
                <button
                  ref={(el) => {
                    optionRefs.current[i] = el;
                  }}
                  type="button"
                  lang={l}
                  aria-current={current ? "true" : undefined}
                  onClick={() => choose(l)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm outline-none transition-colors duration-150 hover:bg-soft focus-visible:bg-soft ${
                    current ? "bg-highlight/50 font-semibold text-primary" : "text-primary"
                  }`}
                >
                  <Flag locale={l} />
                  <span className="flex-1">{LANGUAGES[l].name}</span>
                  {current && (
                    <svg aria-hidden viewBox="0 0 20 20" className="size-4 text-primary-hover" fill="currentColor">
                      <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" />
                    </svg>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
