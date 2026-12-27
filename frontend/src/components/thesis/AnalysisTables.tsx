"use client";

import { useEffect, useState } from "react";
import { thesisWorkApi, type AnalysisFigure, type AnalysisTable } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";

/** Computed Chapter Four tables, each followed by its chart. The numbers come from the server only. */
export function AnalysisTables({
  thesisId,
  tables,
  figures,
  tx,
}: {
  thesisId: string;
  tables: AnalysisTable[];
  figures: AnalysisFigure[];
  tx: WorkText;
}) {
  const placed = new Set<string>();
  return (
    <div className="space-y-6">
      {tables.map((t) => {
        const charts = figures.filter((f) => f.table === t.id);
        charts.forEach((f) => placed.add(f.id));
        return (
          <div key={t.id}>
            <ResultTable table={t} />
            {charts.map((f) => (
              <Chart key={f.id} thesisId={thesisId} figure={f} tx={tx} />
            ))}
          </div>
        );
      })}
      {figures
        .filter((f) => !placed.has(f.id))
        .map((f) => (
          <Chart key={f.id} thesisId={thesisId} figure={f} tx={tx} />
        ))}
    </div>
  );
}

export function ResultTable({ table }: { table: AnalysisTable }) {
  return (
    <figure>
      <figcaption className="mb-2 text-sm font-semibold text-primary">
        {table.label}: {table.title}
      </figcaption>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead className="bg-soft">
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} scope="col" className={`border-b border-line px-3 py-2 font-medium text-primary ${i ? "text-end" : "text-start"}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, ri) => (
              <tr key={ri} className={table.kind === "frequency" && ri === table.rows.length - 1 ? "font-medium" : ""}>
                {table.columns.map((_, ci) => (
                  <td key={ci} className={`border-b border-line-soft px-3 py-1.5 tabular-nums ${ci ? "text-end" : "text-start text-primary"}`}>
                    {r[ci] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="mt-1.5 text-xs text-muted">{table.note}</p>}
    </figure>
  );
}

function Chart({ thesisId, figure, tx }: { thesisId: string; figure: AnalysisFigure; tx: WorkText }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    thesisWorkApi
      .figure(thesisId, figure.id)
      .then((blob) => {
        if (!alive) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [thesisId, figure.id]);
  return (
    <figure className="mt-4">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private blob URL, not an optimisable image
        <img src={url} alt={tx.data.chartAlt(figure.title)} className="w-full max-w-[640px] rounded-lg border border-line-soft" />
      ) : (
        <div className="h-40 max-w-[640px] animate-pulse rounded-lg bg-soft" aria-hidden="true" />
      )}
      <figcaption className="mt-1.5 text-sm text-muted">
        <span className="font-semibold text-primary">{figure.label}:</span> {figure.title}
      </figcaption>
    </figure>
  );
}
