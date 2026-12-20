"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, ErrorNote, Input } from "@/components/ui";
import { api, type Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";

interface Stats {
  users_total: number;
  users_active: number;
  users_by_role: Record<Role, number>;
  signups_last_30_days: { date: string; count: number }[];
}

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  date_joined: string;
  last_login: string | null;
}

interface Page<T> {
  results: T[];
  count?: number;
}

const ROLES: Role[] = ["student", "lecturer", "inst_admin", "super_admin"];

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const a = t.admin;
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Stats>("/admin/stats")
      .then(setStats)
      .catch((e) => setError(e instanceof Error ? e.message : t.common.error));
  }, [t.common.error]);

  const loadUsers = useCallback(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (role) params.set("role", role);
    api<Page<AdminUser> | AdminUser[]>(`/admin/users?${params}`)
      .then((d) => setUsers(Array.isArray(d) ? d : d.results))
      .catch((e) => setError(e instanceof Error ? e.message : t.common.error));
  }, [search, role, t.common.error]);

  useEffect(() => {
    const id = setTimeout(loadUsers, 250); // debounce typing
    return () => clearTimeout(id);
  }, [loadUsers]);

  const max = Math.max(1, ...(stats?.signups_last_30_days.map((d) => d.count) ?? [1]));
  const cards = stats
    ? [
        { label: a.totalUsers, value: stats.users_total },
        { label: a.activeUsers, value: stats.users_active },
        { label: a.students, value: stats.users_by_role.student },
        { label: a.lecturers, value: stats.users_by_role.lecturer },
        { label: a.institutions, value: stats.users_by_role.inst_admin },
        { label: a.superAdmins, value: stats.users_by_role.super_admin },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{a.title}</h1>
      <p className="mt-1 text-sm text-muted">{user?.full_name}</p>
      <div className="mt-4">
        <ErrorNote message={error} />
      </div>

      <section className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label} className="border-t-[3px] border-t-accent p-5">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="mt-2 font-display text-3xl font-extrabold">{c.value}</p>
          </Card>
        ))}
      </section>

      <Card className="mt-6 p-5">
        <h2 className="text-sm font-medium">{a.signups}</h2>
        <div className="mt-4 flex h-32 items-end gap-1" role="img" aria-label={a.signupsChart}>
          {stats?.signups_last_30_days.map((d) => (
            <div
              key={d.date}
              title={`${d.date}: ${d.count}`}
              className="flex-1 rounded-t bg-accent transition-colors hover:bg-accent-strong"
              style={{ height: `${Math.max(d.count ? 8 : 2, (d.count / max) * 100)}%` }}
            />
          ))}
        </div>
      </Card>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-2xl">{a.users}</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-64">
              <Input
                label={a.search}
                id="user-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={a.searchPlaceholder}
              />
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-primary">{a.role}</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role | "")}
                className="rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
              >
                <option value="">{a.allRoles}</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t.roles[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <Card className="mt-4 overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{a.name}</th>
                <th className="px-4 py-3 text-start font-medium">{a.email}</th>
                <th className="px-4 py-3 text-start font-medium">{a.role}</th>
                <th className="px-4 py-3 text-start font-medium">{a.status}</th>
                <th className="px-4 py-3 text-start font-medium">{a.joined}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-line-soft last:border-0">
                  <td className="px-4 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3" dir="ltr">
                    {u.email}
                  </td>
                  <td className="px-4 py-3">{t.roles[u.role]}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        u.is_active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                      }`}
                    >
                      {u.is_active ? a.active : a.disabled}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">{u.date_joined.slice(0, 10)}</td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    {a.noUsers}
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
