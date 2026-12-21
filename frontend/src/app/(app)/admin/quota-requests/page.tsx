"use client";

import { useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Card, ErrorNote } from "@/components/ui";
import { WARN_AT, fetchQuotaSummary, type QuotaSummary } from "@/lib/quota-api";
import { QUOTA_TEXT } from "@/lib/quota-text";
import { useLocale } from "@/lib/locale";

// Super Admin only: the parent admin/layout.tsx guard redirects everyone else.
// Placeholder until the forms app (Phase 1) adds QuotaRequest — TASKS.md, Marxaladda Admin, C5.

export default function AdminQuotaRequestsPage() {
  const { locale } = useLocale();
  const q = QUOTA_TEXT[locale];
  const [data, setData] = useState<QuotaSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchQuotaSummary()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : q.loadError));
  }, [q.loadError]);

  const nf = new Intl.NumberFormat(locale);
  const quota = data?.defaultQuota ?? 500;
  const warn = Math.round(quota * WARN_AT);
  const columns = [q.form, q.requestedBy, q.extra, q.collectors, q.purpose, q.date, q.status];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{q.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{q.intro}</p>
      <div className="mt-6">
        <AdminTabs />
      </div>

      <ErrorNote message={error} />

      <div className={`grid gap-4 sm:grid-cols-2 ${data ? "" : "opacity-60"}`}>
        <Card className="p-5">
          <p className="text-sm text-muted">{q.defaultQuota}</p>
          <p className="mt-2 font-display text-[32px] leading-none">{data ? nf.format(quota) : "—"}</p>
          <p className="mt-2 text-xs text-muted">{data ? q.warnAt(warn) : " "}</p>
          <p className="mt-1 text-xs text-muted">{q.defaultQuotaNote}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted">{q.pending}</p>
          <p className="mt-2 font-display text-[32px] leading-none">{data ? nf.format(data.pending) : "—"}</p>
          <p className="mt-2 text-xs text-muted">{q.phase}</p>
        </Card>
      </div>

      <Card className="mt-6 p-5">
        <h2 className="text-sm font-medium">{q.howTitle}</h2>
        <ol className="mt-3 list-decimal space-y-2 ps-5 text-sm">
          {q.how.map((line, i) => (
            <li key={i}>{line(nf.format(quota), nf.format(warn))}</li>
          ))}
        </ol>
      </Card>

      <Card className="mt-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {columns.map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center">
                <p className="text-muted">{q.empty}</p>
                <p className="mx-auto mt-3 max-w-md rounded-xl border border-dashed border-line bg-surface p-4 text-sm">
                  <span className="font-medium text-primary-hover">{q.phase}</span>
                  <span className="mt-1 block text-muted">{q.phaseBody}</span>
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}
