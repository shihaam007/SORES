"use client";

import { useEffect, useRef } from "react";

export const OTP_LENGTH = 6;

export function emptyCode() {
  return Array<string>(OTP_LENGTH).fill("");
}

/**
 * Six one-digit boxes for a sign-in code. Typing moves to the next box, Backspace goes back, the arrow
 * keys move, and pasting (or the browser's one-time-code autofill) fills every box at once.
 * `onComplete` runs when the sixth digit arrives. When every box is empty the first one takes focus.
 */
export function OtpBoxes({
  value,
  onChange,
  onComplete,
  label,
  invalid = false,
  disabled = false,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  onComplete?: (code: string) => void;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const empty = value.every((d) => !d);

  useEffect(() => {
    if (empty && !disabled) refs.current[0]?.focus();
  }, [empty, disabled]);

  function focus(i: number) {
    const el = refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, i))];
    el?.focus();
    el?.select();
  }

  /** Put digits from `text` into the boxes starting at `from`. */
  function fill(from: number, text: string) {
    const digits = text.replace(/\D/g, "");
    if (!digits) return;
    const next = [...value];
    let i = from;
    for (const d of digits) {
      if (i >= OTP_LENGTH) break;
      next[i++] = d;
    }
    onChange(next);
    focus(i);
    if (next.every(Boolean)) onComplete?.(next.join(""));
  }

  function onKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !value[i] && i > 0) {
      e.preventDefault();
      const next = [...value];
      next[i - 1] = "";
      onChange(next);
      focus(i - 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      focus(i + 1);
    }
  }

  return (
    // Digits read left to right in every language, Arabic included.
    <div dir="ltr" role="group" aria-label={label} className="mx-auto grid max-w-[372px] grid-cols-6 gap-2 sm:gap-3">
      {value.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) {
              const next = [...value];
              next[i] = "";
              onChange(next);
            } else fill(i, v.length > 1 && digit ? v.replace(digit, "") || v : v);
          }}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => {
            e.preventDefault();
            fill(i, e.clipboardData.getData("text"));
          }}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          pattern="[0-9]*"
          aria-label={`${label} ${i + 1}`}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className={`aspect-square w-full min-w-0 rounded-xl border-2 text-center font-mono text-xl font-semibold text-primary caret-primary-hover outline-none transition duration-150 sm:text-2xl ${
            invalid
              ? "border-red-300 bg-red-50"
              : digit
                ? "border-line bg-white"
                : "border-transparent bg-[#f1f3fb]"
          } focus:border-primary-hover focus:bg-white focus:ring-4 focus:ring-highlight/60 disabled:opacity-60`}
        />
      ))}
    </div>
  );
}
