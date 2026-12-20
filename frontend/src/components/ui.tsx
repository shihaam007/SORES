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
  return `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover focus-visible:ring-offset-2 focus-visible:ring-offset-page disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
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
        className={`w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight ${className}`}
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
