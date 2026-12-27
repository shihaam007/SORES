"use client";

import { useEffect, useState } from "react";
import { GraduationIcon } from "@/components/icons";
import { LockedCard } from "@/components/thesis/LockedCard";
import { Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisApi, type ThesisAccessState } from "@/lib/thesis-api";
import { THESIS_TEXT } from "@/lib/thesis-text";

/**
 * /thesis: locked (what it does + $30) until bought or granted; then the thesis workspace.
 * The workspace itself (theses list, chapters) arrives with the next phase; access is enforced by the server.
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
      {state.has_access && (
        <Card className="p-6 sm:p-10">
          <span className="grid size-12 place-items-center rounded-xl bg-highlight text-accent">
            <GraduationIcon className="size-6" />
          </span>
          <h1 className="mt-5 font-display text-[28px] leading-tight">{tx.unlocked.title}</h1>
          <p className="mt-2 max-w-2xl text-muted">{tx.unlocked.body}</p>
          {(state.source === "grant" || state.source === "purchase") && (
            <p className="mt-4 text-sm font-medium text-accent">
              {state.source === "grant" ? tx.unlocked.viaGrant : tx.unlocked.viaPurchase}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
