"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import type { ColumnRole, ThesisDataset } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";
import { fieldClass } from "./fields";

const ROLES: ColumnRole[] = ["variable", "independent", "dependent", "identifier", "ignore"];

/** The student says what each column is (role and table label), then confirms: the analysis runs on the server. */
export function DataMapper({
  dataset,
  tx,
  editable,
  busy,
  onConfirm,
}: {
  dataset: ThesisDataset;
  tx: WorkText;
  editable: boolean;
  busy: boolean;
  onConfirm: (columns: { index: number; role: ColumnRole; label: string }[]) => void;
}) {
  const t = tx.data;
  const [cols, setCols] = useState(() => dataset.schema.map((c) => ({ index: c.index, role: c.role, label: c.label })));
  const usable = cols.some((c, i) => ["variable", "independent", "dependent"].includes(c.role) && ["number", "category"].includes(dataset.schema[i].type));

  function set(i: number, patch: Partial<(typeof cols)[number]>) {
    setCols((all) => all.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  }

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead className="bg-soft text-start">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium text-primary">{t.colName}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium text-primary">{t.colType}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium text-primary">{t.colRole}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium text-primary">{t.colLabel}</th>
            </tr>
          </thead>
          <tbody>
            {dataset.schema.map((c, i) => {
              const analysable = c.type === "number" || c.type === "category";
              return (
                <tr key={c.index} className="border-t border-line-soft align-top">
                  <td className="max-w-[220px] px-3 py-2 text-primary">
                    <span className="block break-words">{c.name}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted">
                    {t.types[c.type]}
                    {c.likert && c.type === "number" && <span className="block text-xs">{t.scale}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`${t.colRole}: ${c.name}`}
                      value={cols[i].role}
                      disabled={!editable || busy}
                      onChange={(e) => set(i, { role: e.target.value as ColumnRole })}
                      className={`${fieldClass} py-1.5 text-sm`}
                    >
                      {ROLES.filter((r) => analysable || r === "identifier" || r === "ignore" || r === cols[i].role).map((r) => (
                        <option key={r} value={r}>
                          {t.roles[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      aria-label={`${t.colLabel}: ${c.name}`}
                      value={cols[i].label}
                      maxLength={200}
                      disabled={!editable || busy || cols[i].role === "identifier" || cols[i].role === "ignore"}
                      onChange={(e) => set(i, { label: e.target.value })}
                      className={`${fieldClass} py-1.5 text-sm`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={busy || !usable} onClick={() => onConfirm(cols)}>
            {dataset.confirmed_at ? t.reanalyse : t.confirm}
          </Button>
          {!usable && <p className="text-sm text-muted">{t.noUsable}</p>}
        </div>
      )}
    </div>
  );
}
