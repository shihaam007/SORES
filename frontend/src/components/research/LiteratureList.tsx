"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TrashIcon } from "@/components/icons";
import { deleteLiterature, LIT_TEXT, listLiterature, type LitRunRow } from "@/lib/literature";
import { useLocale } from "@/lib/locale";

const TONE = { running: "bg-amber-50 text-amber-800", done: "bg-emerald-50 text-emerald-800", failed: "bg-red-50 text-red-700" } as const;

/** My AI literature searches, on the My research page. Hidden until it has loaded; quiet on errors. */
export function LiteratureList() {
  const { locale } = useLocale();
  const x = LIT_TEXT[locale];
  const [rows, setRows] = useState<LitRunRow[] | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      listLiterature()
        .then((r) => {
          if (stop) return;
          setRows(r.results);
          // Refresh while one is still running, so its status changes here too.
          if (r.results.some((x) => x.status === "running")) timer = setTimeout(load, 4000);
        })
        .catch(() => !stop && setRows((r) => r ?? []));
    load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  async function remove(id: string) {
    if (!window.confirm(x.removeConfirm)) return;
    try {
      await deleteLiterature(id);
      setRows((r) => (r ?? []).filter((row) => row.id !== id));
    } catch {
      /* stays in the list */
    }
  }

  if (rows === null) return null;
  return (
    <section className="mt-8 rounded-xl border border-line bg-white p-5 shadow-soft sm:p-6">
      <h2 className="font-display text-lg">{x.listTitle}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{x.listEmpty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <Link href={`/research/literature/${r.id}`} className="min-w-0 flex-1 truncate font-medium text-primary hover:underline" dir="auto">
                {r.title}
              </Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[r.status]}`}>{x.status[r.status]}</span>
              {r.status === "done" && <span className="text-xs text-muted tabular-nums">{x.stats(r.collected, r.unique, r.chosen)}</span>}
              <button type="button" onClick={() => remove(r.id)} aria-label={x.remove} title={x.remove} className="rounded-md p-1 text-muted hover:bg-soft hover:text-red-700">
                <TrashIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
