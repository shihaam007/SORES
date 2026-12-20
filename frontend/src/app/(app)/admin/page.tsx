"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Card, ErrorNote } from "@/components/ui";
import { fetchOverview, type Activity, type Overview } from "@/lib/admin-api";
import { ADMIN_TEXT, type AdminText } from "@/lib/admin-text";
import type { Role } from "@/lib/api";
import { useLocale } from "@/lib/locale";

function describe(act: Activity, a: AdminText, roleLabel: (r: Role) => string): string {
  const actor = act.actor?.full_name ?? a.overview.system;
  const target = act.meta.email ?? "—";
  const f = a.activity;
  switch (act.action) {
    case "user.registered":
      return f["user.registered"](actor);
    case "user.activated":
      return f["user.activated"](actor, target);
    case "user.deactivated":
      return f["user.deactivated"](actor, target);
    case "user.suspended":
      return f["user.suspended"](actor, target);
    case "user.deleted":
      return f["user.deleted"](actor, target);
    case "user.role_changed":
      return f["user.role_changed"](actor, target, roleLabel(act.meta.to as Role));
    default:
      return f.fallback(actor, act.action);
  }
}

export default function AdminOverviewPage() {
  const { locale, t } = useLocale();
  const a = ADMIN_TEXT[locale];
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchOverview()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : t.common.error));
  }, [t.common.error]);

  const o = a.overview;
  const totals = data?.totals;
  const cards = totals
    ? [
        { label: o.researchers, value: totals.researchers },
        { label: o.universities, value: totals.universities },
        { label: o.projects, value: totals.research_projects },
        { label: o.forms, value: totals.forms },
        {
          label: o.pending,
          value: totals.pending_approvals,
          note: o.pendingDetail(data.pending_approvals.institutions, data.pending_approvals.quota_requests),
          highlight: totals.pending_approvals > 0,
        },
      ]
    : [];
  const max = Math.max(1, ...(data?.signups_last_30_days.map((d) => d.count) ?? [1]));
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{o.title}</h1>
      <div className="mt-6">
        <AdminTabs />
      </div>
      <ErrorNote message={error} />

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((c) => (
          <Card key={c.label} className={`border-t-[3px] p-5 ${c.highlight ? "border-t-red-600" : "border-t-accent"}`}>
            <p className="text-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-3xl font-extrabold">{c.value}</p>
            {c.note && <p className="mt-1 text-xs text-muted">{c.note}</p>}
          </Card>
        ))}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-medium">{o.signups}</h2>
          <div className="mt-4 flex h-36 items-end gap-1" role="img" aria-label={o.signupsChart}>
            {data?.signups_last_30_days.map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.count}`}
                className="flex-1 rounded-t bg-accent-strong transition-colors hover:bg-accent"
                style={{ height: `${Math.max(d.count ? 8 : 2, (d.count / max) * 100)}%` }}
              />
            ))}
          </div>
          <Link href="/admin/users" className="mt-5 inline-block text-sm font-medium text-primary underline-offset-2 hover:underline">
            {o.viewUsers}
          </Link>
        </Card>

        <Card className="p-5 lg:col-span-3">
          <h2 className="text-sm font-medium">{o.recent}</h2>
          {data && data.recent_activities.length === 0 && <p className="mt-4 text-sm text-muted">{o.noActivity}</p>}
          <ul className="mt-3 divide-y divide-line-soft">
            {data?.recent_activities.map((act) => (
              <li key={act.id} className="py-3">
                <p className="text-sm">{describe(act, a, (r) => t.roles[r])}</p>
                {act.meta.reason && (
                  <p className="mt-0.5 text-xs text-muted">
                    {a.activity.reason}: {act.meta.reason}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted">{fmt.format(new Date(act.created_at))}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
