import Link from "next/link";

/** SORES wordmark. Use tone="light" on dark surfaces (sidebar, dark bands). */
export function Logo({ href = "/", tone = "dark" }: { href?: string; tone?: "dark" | "light" }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-accent font-display text-lg leading-none font-extrabold text-on-accent">
        S
      </span>
      <span
        className={`font-display text-xl leading-none font-extrabold tracking-tight ${
          tone === "light" ? "text-white" : "text-primary"
        }`}
      >
        SORES<span className="text-accent">.</span>
      </span>
    </Link>
  );
}
