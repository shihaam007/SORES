import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-primary font-serif text-xl leading-none text-white">
        S
      </span>
      <span className="font-serif text-xl tracking-wide text-primary">SORES</span>
    </Link>
  );
}
