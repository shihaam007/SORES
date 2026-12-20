"use client";

import { useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { errorText } from "@/components/admin/AdminKit";
import { RangePicker, UsageReport } from "@/components/reports/UsageReport";
import { Button, Card, ErrorNote } from "@/components/ui";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { downloadCsv } from "@/lib/export";
import { useLocale } from "@/lib/locale";
import { lastDays, reportsApi, type DateRange, type InstitutionRow } from "@/lib/reports-api";
import { RN_TEXT } from "@/lib/rn-text";

const COLS = ["students", "lecturers", "active_users", "projects", "new_projects", "published", "pending_requests", "open_tickets"] as const;

export default function AdminReportsPage() {
  const { locale } = useLocale();
  const r = RN_TEXT[locale].reports;
  const c = ORG_TEXT[locale].common;
  const [range, setRange] = useState<DateRange>(() => lastDays(30));
  const [unis, setUnis] = useState<InstitutionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      reportsApi
        .institutions(range)
        .then((d) => {
          if (!live) return;
          setUnis(d.institutions);
          setError(null);
        })
        .catch((e) => live && setError(errorText(e, c.loadError)));
    }, 0);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [range, c.loadError]);

  const headers: Record<(typeof COLS)[number], string> = {
    students: r.cols.students,
    lecturers: r.cols.lecturers,
    active_users: r.cols.active,
    projects: r.cols.projects,
    new_projects: r.cols.newProjects,
    published: r.cols.published,
    pending_requests: r.cols.pending,
    open_tickets: r.cols.tickets,
  };
  const fmt = new Intl.NumberFormat(locale);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{r.title}</h1>
      <div className="mt-6">
        <AdminTabs />
      </div>

      <div className="mb-8">
        <RangePicker value={range} onChange={setRange} />
      </div>

      <UsageReport range={range} load={reportsApi.usage} />

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted">{r.sections.universities}</h2>
          {unis && unis.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadCsv(
                  `sores-universities-${range.from}_${range.to}.csv`,
                  [r.cols.name, ...COLS.map((k) => headers[k])],
                  unis.map((u) => [u.name, ...COLS.map((k) => u[k])]),
                )
              }
            >
              {r.downloadCsv}
            </Button>
          )}
        </div>
        <ErrorNote message={error} />
        <Card className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-start text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {r.cols.name}
                </th>
                {COLS.map((k) => (
                  <th key={k} scope="col" className="px-3 py-3 text-end font-medium">
                    {headers[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {unis?.map((u) => (
                <tr key={u.id} className="border-b border-line-soft last:border-0">
                  <th scope="row" className="px-4 py-3 text-start font-medium">
                    {u.name}
                  </th>
                  {COLS.map((k) => (
                    <td key={k} className="px-3 py-3 text-end tabular-nums">
                      {fmt.format(u[k])}
                    </td>
                  ))}
                </tr>
              ))}
              {unis && unis.length === 0 && (
                <tr>
                  <td colSpan={COLS.length + 1} className="px-4 py-8 text-center text-muted">
                    {r.emptyUnis}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
