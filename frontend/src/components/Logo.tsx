import Link from "next/link";

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span
        className={`grid size-8 place-items-center rounded-lg font-display text-lg font-bold ${
          dark ? "bg-white text-navy" : "bg-navy text-white"
        }`}
      >
        S
      </span>
      <span className={`font-display text-lg font-bold ${dark ? "text-white" : "text-navy"}`}>
        SORES
      </span>
    </Link>
  );
}
