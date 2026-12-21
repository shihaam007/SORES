"use client";

import { useState } from "react";

// Basic UI building blocks (SORES design system).

type Variant = "primary" | "dark" | "secondary" | "outline" | "ghost";
type Size = "md" | "lg" | "sm";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-on-accent font-semibold shadow-soft hover:bg-accent-hover active:bg-accent",
  dark: "bg-ink text-white font-semibold hover:bg-ink-soft",
  secondary: "bg-line-soft text-primary hover:bg-highlight",
  outline: "border border-line bg-white text-primary hover:border-primary/40 hover:bg-soft",
  ghost: "bg-transparent text-primary hover:bg-soft",
};

const SIZES: Record<Size, string> = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2.5 text-sm",
  lg: "px-6 py-3 text-base",
};

/** Class names for a button; also used on <Link> so links can look like buttons. */
export function buttonClass(variant: Variant = "primary", size: Size = "md", className = "") {
  return `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 focus-visible:ring-offset-page disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
}

export function Button({
  className = "",
  variant = "primary",
  size = "md",
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function Input({
  label,
  id,
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block text-sm font-medium text-primary">{label}</span>
      <input
        id={id}
        className={`w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight aria-[invalid=true]:border-red-400 ${className}`}
        {...props}
      />
    </label>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
      {message}
    </p>
  );
}

export function Card({ className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-xl border border-line bg-white shadow-soft ${className}`} {...props} />;
}

/** Password field with a show/hide toggle. */
export function PasswordInput({
  label,
  id,
  showLabel,
  hideLabel,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: string;
  id: string;
  showLabel: string;
  hideLabel: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-primary">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className="w-full rounded-lg border border-line bg-white py-2.5 ps-3.5 pe-11 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight aria-[invalid=true]:border-red-400"
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-e-lg text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-hover"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
