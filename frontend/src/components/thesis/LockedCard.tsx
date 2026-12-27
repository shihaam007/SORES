import Link from "next/link";
import { CheckIcon, GraduationIcon, LockIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";
import type { ThesisText } from "@/lib/thesis-text";

/** What the AI Thesis Agent does, its one-time price, and the way to unlock it. */
export function LockedCard({ tx, price }: { tx: ThesisText; price: string }) {
  const h = tx.hero;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
      <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-primary-hover uppercase rtl:tracking-normal">
            <GraduationIcon className="size-4" />
            {h.eyebrow}
          </p>
          <h1 className="mt-3 font-display text-[28px] leading-[1.15] sm:text-[34px]">{h.title}</h1>
          <p className="mt-3 max-w-xl text-muted">{h.subtitle}</p>
          <ol className="mt-7 space-y-4">
            {h.steps.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-highlight text-sm font-semibold text-accent">
                  {i + 1}
                </span>
                <span>
                  <span className="block font-semibold text-primary">{s.title}</span>
                  <span className="block text-sm text-muted">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <aside className="flex flex-col justify-center rounded-2xl bg-page p-6 sm:p-8">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-accent shadow-soft">
            <LockIcon className="size-3.5" />
            {tx.locked}
          </span>
          <p className="mt-5 font-display text-5xl leading-none text-primary">{price}</p>
          <p className="mt-2 text-sm text-muted">{h.oneTime}</p>
          <Link href="/thesis/checkout" className={buttonClass("primary", "lg", "mt-6 w-full")}>
            {h.unlock(price)}
          </Link>
          <p className="mt-5 flex gap-2 text-sm text-muted">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent" />
            {h.honest}
          </p>
        </aside>
      </div>
    </section>
  );
}
