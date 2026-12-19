import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/login" className="rounded-xl px-4 py-2 text-ink hover:bg-iris-light">
            Gal
          </Link>
          <Link href="/register" className="rounded-xl bg-iris px-4 py-2 font-medium text-white hover:bg-iris-dark">
            Bilow bilaash
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-6 pb-24 pt-20 text-center">
        <p className="text-sm font-medium uppercase tracking-wider text-iris">Somali Researchers</p>
        <h1 className="mt-4 font-display text-4xl font-bold leading-tight text-navy sm:text-5xl">
          Cilmi-baaris fudud, xog sax ah, aqoon la wadaago.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted">
          Raadi papers adigoo AI isticmaalaya, samee foomam xog-ururin, hel falanqayn toos ah, kuna daabac
          cilmi-baaristaada repository-ga jaamacadda. Dhammaan hal meel.
        </p>
        <div className="mt-10 flex justify-center gap-3">
          <Link href="/register" className="rounded-xl bg-iris px-6 py-3 font-medium text-white hover:bg-iris-dark">
            Samee akoon
          </Link>
          <Link href="/login" className="rounded-xl border border-line bg-white px-6 py-3 font-medium text-navy">
            Gal akoonkaaga
          </Link>
        </div>
      </main>
    </div>
  );
}
