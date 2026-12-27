"use client";

import { useCallback, useEffect, useState } from "react";
import { QUOTA_TEXT, ResponseQuotaDialog } from "@/components/admin/ResponseQuotaDialog";
import { UserActionDialog, type UserAction } from "@/components/admin/UserActionDialog";
import { ThesisAccessDialog } from "@/components/thesis/ThesisAccessDialog";
import { Button, Card, ErrorNote, Input } from "@/components/ui";
import { PAGE_SIZE, fetchUsers, type AdminUser, type UserQuery, type UserStatus } from "@/lib/admin-api";
import { ADMIN_TEXT } from "@/lib/admin-text";
import type { Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { THESIS_TEXT } from "@/lib/thesis-text";

const ROLES: Role[] = ["student", "researcher", "lecturer", "inst_admin", "super_admin"];
// Deleted accounts have their own section (view "deleted"), with Restore and Delete permanently.
const STATUSES: UserStatus[] = ["active", "deactivated", "suspended"];
type View = "active" | "deleted";

const EMPTY: UserQuery = {
  search: "",
  role: "",
  status: "",
  joinedAfter: "",
  joinedBefore: "",
  ordering: "-created_at",
  page: 1,
};

const BADGE: Record<UserStatus, string> = {
  active: "bg-green-100 text-green-800",
  deactivated: "bg-gray-200 text-gray-700",
  suspended: "bg-amber-100 text-amber-900",
  deleted: "bg-red-100 text-red-800",
};

function actionsFor(status: UserStatus, permanentlyDeleted: boolean): UserAction[] {
  if (permanentlyDeleted) return [];
  switch (status) {
    case "active":
      return ["deactivate", "suspend", "role", "delete"];
    case "deactivated":
      return ["activate", "suspend", "role", "delete"];
    case "suspended":
      return ["activate", "deactivate", "role", "delete"];
    case "deleted":
      return ["restore", "purge"];
  }
}

const selectClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight";

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const { locale, t } = useLocale();
  const a = ADMIN_TEXT[locale];
  const u = a.users;

  const [query, setQuery] = useState<UserQuery>(EMPTY);
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ user: AdminUser; action: UserAction } | null>(null);
  const [quotaUser, setQuotaUser] = useState<AdminUser | null>(null);
  const [thesisUser, setThesisUser] = useState<AdminUser | null>(null);
  const [view, setView] = useState<View>("active");
  const [deletedCount, setDeletedCount] = useState<number | null>(null);

  // /admin/users?view=deleted opens the Deleted users section.
  useEffect(() => {
    const id = setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("view") === "deleted") setView("deleted");
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    fetchUsers(view === "deleted" ? { ...query, status: "deleted" } : query)
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : u.loadError))
      .finally(() => setLoading(false));
    // The tab shows how many deleted accounts wait for a decision.
    fetchUsers({ ...EMPTY, status: "deleted" })
      .then((d) => setDeletedCount(d.count))
      .catch(() => setDeletedCount(null));
  }, [query, view, u.loadError]);

  function openView(next: View) {
    setView(next);
    setQuery(EMPTY);
    setNotice(null);
    const url = new URL(window.location.href);
    if (next === "deleted") url.searchParams.set("view", "deleted");
    else url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    const id = setTimeout(load, query.search ? 250 : 0); // debounce typing only
    return () => clearTimeout(id);
  }, [load, query.search]);

  const set = (patch: Partial<UserQuery>) => setQuery((q) => ({ ...q, ...patch, page: patch.page ?? 1 }));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const filtered = JSON.stringify({ ...query, page: 1 }) !== JSON.stringify(EMPTY);
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const actionLabel: Record<UserAction, string> = {
    activate: a.actionsMenu.activate,
    restore: a.actionsMenu.restore,
    purge: a.purge.menu,
    deactivate: a.actionsMenu.deactivate,
    suspend: a.actionsMenu.suspend,
    role: a.actionsMenu.changeRole,
    delete: a.actionsMenu.delete,
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="mb-6 font-display text-[32px] leading-tight">{u.title}</h1>

      <div role="tablist" aria-label={u.title} className="mb-6 flex gap-1 border-b border-line">
        {(["active", "deleted"] as View[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => view !== key && openView(key)}
            className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${
              view === key ? "border-accent text-primary" : "border-transparent text-muted hover:text-primary"
            }`}
          >
            {u.views[key]}
            {key === "deleted" && deletedCount !== null && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{deletedCount}</span>
            )}
          </button>
        ))}
      </div>
      {view === "deleted" && <p className="mb-4 max-w-3xl text-sm text-muted">{u.deletedIntro}</p>}

      <Card className="p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={u.search}
            id="user-search"
            value={query.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder={u.searchPlaceholder}
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{u.role}</span>
            <select value={query.role} onChange={(e) => set({ role: e.target.value })} className={selectClass}>
              <option value="">{u.allRoles}</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t.roles[r]}
                </option>
              ))}
              <option value="lecturer_requested">{u.lecturerRequests}</option>
            </select>
          </label>
          {view === "active" && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-primary">{u.status}</span>
              <select value={query.status} onChange={(e) => set({ status: e.target.value })} className={selectClass}>
                <option value="">{u.allStatuses}</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {a.status[s]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-primary">{u.sort}</span>
            <select value={query.ordering} onChange={(e) => set({ ordering: e.target.value })} className={selectClass}>
              <option value="-created_at">{u.sortNewest}</option>
              <option value="created_at">{u.sortOldest}</option>
              <option value="full_name">{u.sortName}</option>
              <option value="-last_login">{u.sortLogin}</option>
            </select>
          </label>
          <Input
            label={u.joinedAfter}
            id="joined-after"
            type="date"
            value={query.joinedAfter}
            onChange={(e) => set({ joinedAfter: e.target.value })}
          />
          <Input
            label={u.joinedBefore}
            id="joined-before"
            type="date"
            value={query.joinedBefore}
            onChange={(e) => set({ joinedBefore: e.target.value })}
          />
          {filtered && (
            <div className="flex items-end">
              <Button variant="ghost" onClick={() => setQuery(EMPTY)}>
                {u.clear}
              </Button>
            </div>
          )}
        </div>
      </Card>

      <div className="mt-4 space-y-3" aria-live="polite">
        <ErrorNote message={error} />
        {notice && (
          <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3.5 py-2.5 text-sm text-green-800">
            {notice}
          </p>
        )}
      </div>

      <p className="mt-6 text-sm text-muted">{u.count(count)}</p>
      <Card className={`mt-2 overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              {(view === "deleted"
                ? [u.name, u.email, u.role, u.deletedOn, u.deletedBy, u.reason, u.actions]
                : [u.name, u.email, u.role, u.status, u.joined, u.lastLogin, u.actions]
              ).map((h) => (
                <th key={h} className="px-4 py-3 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isMe = row.id === me?.id;
              return (
                <tr key={row.id} className="border-b border-line-soft align-top last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {row.full_name}
                    {isMe && <span className="ms-2 rounded bg-highlight/60 px-1.5 py-0.5 text-xs font-normal">{u.you}</span>}
                  </td>
                  <td className="px-4 py-3" dir="ltr">
                    {row.email}
                  </td>
                  <td className="px-4 py-3">
                    {t.roles[row.role]}
                    {row.signup_type === "lecturer" && row.role !== "lecturer" && (
                      <span className="ms-2 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                        {u.lecturerRequested}
                      </span>
                    )}
                  </td>
                  {view === "deleted" ? (
                    <>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        {row.status_changed_at ? fmt.format(new Date(row.status_changed_at)) : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted">{row.status_changed_by?.full_name ?? "—"}</td>
                      <td className="min-w-[10rem] max-w-[16rem] px-4 py-3 text-muted">{row.status_reason || "—"}</td>
                      <td className="px-4 py-3">
                        {row.anonymized_at ? (
                          <span className="inline-flex whitespace-nowrap rounded-full bg-gray-200 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                            {a.purge.badge}
                          </span>
                        ) : (
                          <div className="flex flex-col gap-2 whitespace-nowrap">
                            <Button size="sm" variant="outline" onClick={() => setDialog({ user: row, action: "restore" })}>
                              {a.actionsMenu.restore}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDialog({ user: row, action: "purge" })}
                              className="border-red-200! text-red-800! hover:bg-red-50!"
                            >
                              {a.purge.menu}
                            </Button>
                          </div>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[row.status]}`}>
                          {row.anonymized_at ? a.purge.badge : a.status[row.status]}
                        </span>
                        {row.status_reason && row.status !== "active" && (
                          <p className="mt-1 max-w-[16rem] text-xs text-muted">{row.status_reason}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{fmt.format(new Date(row.date_joined))}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        {row.last_login ? fmt.format(new Date(row.last_login)) : u.never}
                      </td>
                      <td className="px-4 py-3">
                        {!isMe && !row.anonymized_at && (
                          <select
                            aria-label={`${u.actions}: ${row.full_name}`}
                            value=""
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === "quota") setQuotaUser(row);
                              else if (v === "thesis") setThesisUser(row);
                              else if (v) setDialog({ user: row, action: v as UserAction });
                            }}
                            className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
                          >
                            <option value="">{u.chooseAction}</option>
                            {actionsFor(row.status, !!row.anonymized_at).map((act) => (
                              <option key={act} value={act}>
                                {actionLabel[act]}
                              </option>
                            ))}
                            {row.status !== "deleted" && <option value="quota">{QUOTA_TEXT[locale].action}</option>}
                            {row.status !== "deleted" && row.role !== "super_admin" && (
                              <option value="thesis">{THESIS_TEXT[locale].admin.card}</option>
                            )}
                          </select>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  {view === "deleted" ? u.noDeleted : u.noUsers}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <Button variant="outline" disabled={query.page <= 1} onClick={() => set({ page: query.page - 1 })}>
            {u.prev}
          </Button>
          <span className="text-sm text-muted">{u.page(query.page, pages)}</span>
          <Button variant="outline" disabled={query.page >= pages} onClick={() => set({ page: query.page + 1 })}>
            {u.next}
          </Button>
        </div>
      )}

      {thesisUser && (
        <ThesisAccessDialog
          user={thesisUser}
          onClose={() => setThesisUser(null)}
          onDone={(message) => {
            setThesisUser(null);
            setNotice(message);
          }}
        />
      )}
      {quotaUser && (
        <ResponseQuotaDialog
          user={quotaUser}
          onClose={() => setQuotaUser(null)}
          onDone={(message) => {
            setQuotaUser(null);
            setNotice(message);
            load();
          }}
        />
      )}
      {dialog && (
        <UserActionDialog
          user={dialog.user}
          action={dialog.action}
          onClose={() => setDialog(null)}
          onDone={(_updated, message) => {
            setDialog(null);
            setNotice(message);
            load();
          }}
        />
      )}
    </div>
  );
}
