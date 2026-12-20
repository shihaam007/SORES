"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { Button, Card, ErrorNote, Input } from "@/components/ui";
import { describeActivity } from "@/lib/admin-activity";
import {
  ACTIVITY_GROUPS,
  PAGE_SIZE,
  fetchActivities,
  type Activity,
  type ActivityGroup,
  type ActivityQuery,
} from "@/lib/admin-api";
import { ADMIN_TEXT } from "@/lib/admin-text";
import { useLocale } from "@/lib/locale";

// Super Admin only: the parent admin/layout.tsx guard redirects everyone else.

const EMPTY: ActivityQuery = {
  search: "",
  group: "",
  createdAfter: "",
  createdBefore: "",
  ordering: "-created_at",
  page: 1,
};

const GROUP_BADGE: Record<ActivityGroup, string> = {
  user: "bg-blue-100 text-blue-800",
  security: "bg-red-100 text-red-800",
  institution: "bg-purple-100 text-purple-800",
  subscription: "bg-amber-100 text-amber-900",
  plan: "bg-amber-100 text-amber-900",
  research: "bg-green-100 text-green-800",
  support: "bg-sky-100 text-sky-800",
  notification: "bg-gray-200 text-gray-700",
  settings: "bg-gray-200 text-gray-700",
};

const selectClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";

function groupOf(action: string): ActivityGroup | null {
  const g = action.split(".")[0];
  return (ACTIVITY_GROUPS as readonly string[]).includes(g) ? (g as ActivityGroup) : null;
}

export default function AdminActivityPage() {
  const { locale, t } = useLocale();
  const a = ADMIN_TEXT[locale];
  const l = a.log;

  const [query, setQuery] = useState<ActivityQuery>(EMPTY);
  const [rows, setRows] = useState<Activity[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetchActivities(query)
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : l.loadError))
      .finally(() => setLoading(false));
  }, [query, l.loadError]);

  useEffect(() => {
    const id = setTimeout(load, query.search ? 250 : 0); // debounce typing only
    return () => clearTimeout(id);
  }, [load, query.search]);

  const set = (patch: Partial<ActivityQuery>) => setQuery((q) => ({ ...q, ...patch, page: patch.page ?? 1 }));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const filtered = JSON.stringify({ ...query, page: 1 }) !== JSON.stringify(EMPTY);
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{l.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">{l.intro}</p>
      <div className="mt-6">
        <AdminTabs />
      </div>

      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={l.search}
            id="activity-search"
            value={query.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder={l.searchPlaceholder}
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{l.group}</span>
            <select
              value={query.group}
              onChange={(e) => set({ group: e.target.value as ActivityGroup | "" })}
              className={selectClass}
            >
              <option value="">{l.allGroups}</option>
              {ACTIVITY_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {l.groups[g]}
                </option>
              ))}
            </select>
          </label>
          <Input
            label={l.from}
            id="activity-from"
            type="date"
            value={query.createdAfter}
            max={query.createdBefore || undefined}
            onChange={(e) => set({ createdAfter: e.target.value })}
          />
          <Input
            label={l.to}
            id="activity-to"
            type="date"
            value={query.createdBefore}
            min={query.createdAfter || undefined}
            onChange={(e) => set({ createdBefore: e.target.value })}
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{l.sort}</span>
            <select
              value={query.ordering}
              onChange={(e) => set({ ordering: e.target.value as ActivityQuery["ordering"] })}
              className={selectClass}
            >
              <option value="-created_at">{l.newest}</option>
              <option value="created_at">{l.oldest}</option>
            </select>
          </label>
          {filtered && (
            <div className="flex items-end">
              <Button variant="ghost" onClick={() => setQuery(EMPTY)}>
                {l.clear}
              </Button>
            </div>
          )}
        </div>
      </Card>

      <div className="mt-4" aria-live="polite">
        <ErrorNote message={error} />
      </div>

      <p className="mt-6 text-sm text-muted">{l.count(count)}</p>
      <Card className={`mt-2 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {[l.when, l.who, l.what, l.target, l.ip, l.details].map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const group = groupOf(row.action);
              const hasMeta = Object.keys(row.meta ?? {}).length > 0;
              const expanded = open === row.id;
              return (
                <Fragment key={row.id}>
                  <tr className="border-b border-line-soft align-top last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(row.created_at))}</td>
                    <td className="px-4 py-3">
                      {row.actor ? (
                        <>
                          <p className="font-medium">{row.actor.full_name}</p>
                          <p className="text-xs text-muted" dir="ltr">
                            {row.actor.email}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted">{a.overview.system}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p>{describeActivity(row, a, (r) => t.roles[r])}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5">
                        {group && (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${GROUP_BADGE[group]}`}>
                            {l.groups[group]}
                          </span>
                        )}
                        <code className="text-xs text-muted" dir="ltr">
                          {row.action}
                        </code>
                      </p>
                      {row.meta?.reason && (
                        <p className="mt-1 max-w-[22rem] text-xs text-muted">
                          {a.activity.reason}: {row.meta.reason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs" dir="ltr">
                      {row.target_type ? (
                        <>
                          <p>{row.target_type}</p>
                          <p className="max-w-[12rem] truncate text-muted" title={row.target_id}>
                            {row.target_id}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted" dir="ltr">
                      {row.ip_address || "—"}
                    </td>
                    <td className="px-4 py-3">
                      {hasMeta && (
                        <Button
                          variant="ghost"
                          className="whitespace-nowrap"
                          aria-expanded={expanded}
                          aria-controls={`meta-${row.id}`}
                          onClick={() => setOpen(expanded ? null : row.id)}
                        >
                          {l.details} {expanded ? "▴" : "▾"}
                        </Button>
                      )}
                    </td>
                  </tr>
                  {expanded && (
                    <tr id={`meta-${row.id}`} className="border-b border-line-soft bg-line-soft/40">
                      <td colSpan={6} className="px-4 py-3">
                        <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs" dir="ltr">
                          {JSON.stringify(row.meta, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  {l.noRows}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <Button variant="outline" disabled={query.page <= 1} onClick={() => set({ page: query.page - 1 })}>
            {l.prev}
          </Button>
          <span className="text-sm text-muted">{l.page(query.page, pages)}</span>
          <Button variant="outline" disabled={query.page >= pages} onClick={() => set({ page: query.page + 1 })}>
            {l.next}
          </Button>
        </div>
      )}
    </div>
  );
}
