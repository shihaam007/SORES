"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GraduationIcon, PlusIcon } from "@/components/icons";
import { LockedCard } from "@/components/thesis/LockedCard";
import { buttonClass, Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisApi, thesisWorkApi, type ThesisAccessState, type ThesisRow } from "@/lib/thesis-api";
import { THESIS_TEXT, WORK_TEXT } from "@/lib/thesis-text";

/**
 * /thesis: locked (what it does + $30) until bought or granted; then the list of my theses.
 * After a revoke the list stays readable. Access is enforced by the server.
 */
export default function ThesisPage() {
  const { locale } = useLocale();
  const tx = THESIS_TEXT[locale];
  const [state, setState] = useState<ThesisAccessState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisApi
      .access()
      .then((a) => alive && setState(a))
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [tx.errors.load]);

  if (error) return <ErrorNote message={error} />;
  if (!state) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const price = tx.price(state.price, state.currency);
  if (!state.has_access && !state.read_only) return <LockedCard tx={tx} price={price} />;

  return (
    <div className="space-y-6">
      {state.read_only && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          {tx.readOnly}
        </p>
      )}
      <ThesisList canCreate={state.has_access} via={state.source === "grant" ? tx.unlocked.viaGrant : state.source === "purchase" ? tx.unlocked.viaPurchase : ""} />
    </div>
  );
}

function ThesisList({ canCreate, via }: { canCreate: boolean; via: string }) {
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const [rows, setRows] = useState<ThesisRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .list()
      .then((r) => alive && setRows(r))
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [tx.errors.load]);

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-tight">{tx.list.title}</h1>
          <p className="mt-1.5 max-w-2xl text-muted">{tx.list.subtitle}</p>
          {via && <p className="mt-1 text-sm font-medium text-accent">{via}</p>}
        </div>
        {canCreate && (
          <Link href="/thesis/new" className={buttonClass("primary")}>
            <PlusIcon className="size-4" />
            {tx.list.new}
          </Link>
        )}
      </div>
      <ErrorNote message={error} />
      {!rows && !error && <div className="h-40 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />}
      {rows && rows.length === 0 && (
        <Card className="p-8 text-center sm:p-12">
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-highlight text-accent">
            <GraduationIcon className="size-6" />
          </span>
          <p className="mt-4 font-medium">{tx.list.empty}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">{tx.list.emptyHint}</p>
          {canCreate && (
            <Link href="/thesis/new" className={buttonClass("primary", "md", "mt-5")}>
              {tx.list.new}
            </Link>
          )}
        </Card>
      )}
      {rows && rows.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/thesis/${r.id}`} className="block h-full rounded-xl border border-line bg-white p-5 shadow-soft transition hover:border-primary/30">
                <div className="flex items-center gap-2 text-xs font-medium text-muted">
                  <span className="rounded-full bg-highlight px-2 py-0.5 text-accent">{tx.stages[r.stage]}</span>
                  {r.status === "archived" && <span className="rounded-full bg-line-soft px-2 py-0.5">{tx.list.archived}</span>}
                </div>
                <p className="mt-2.5 line-clamp-2 font-semibold text-primary">{r.title}</p>
                <p className="mt-2 text-sm text-muted">
                  {tx.list.chapters(r.approved_chapters)} · {tx.list.updated} {date.format(new Date(r.updated_at))}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
