"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { PlusIcon } from "@/components/icons";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { useLocale } from "@/lib/locale";
import {
  membersApi,
  rolesFor,
  type Department,
  type Member,
  type MemberRole,
  type MyInstitution,
} from "@/lib/members-api";

type View = "active" | "pending" | "rejected";
type DialogState =
  | { kind: "add" }
  | { kind: "approve"; member: Member }
  | { kind: "reject"; member: Member }
  | { kind: "remove"; member: Member }
  | { kind: "password"; member: Member };

/** Institution admin: members, join requests (approve / reject) and adding accounts. Own institution only. */
export default function InstitutionMembersPage() {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const c = ORG_TEXT[locale].common;
  const [inst, setInst] = useState<MyInstitution | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [view, setView] = useState<View>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("status") === "pending" ? "pending" : "active",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Member[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [version, setVersion] = useState(0);

  const loadInst = useCallback(() => {
    membersApi.institution().then(setInst).catch(() => {});
    membersApi.departments().then(setDepartments).catch(() => {});
  }, []);

  useEffect(() => {
    const id = setTimeout(loadInst, 0);
    return () => clearTimeout(id);
  }, [loadInst, version]);

  useEffect(() => {
    let cancelled = false;
    const id = setTimeout(
      () => {
        setLoading(true);
        membersApi
          .list({ status: view, search: search.trim(), page })
          .then((d) => {
            if (cancelled) return;
            setRows(d.results);
            setCount(d.count);
            setError(null);
          })
          .catch((e) => !cancelled && setError(errorText(e, c.loadError)))
          .finally(() => !cancelled && setLoading(false));
      },
      search ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [view, search, page, version, c.loadError]);

  const roles = rolesFor(inst?.kind);
  const full = !!inst?.member_limit && inst.members_count >= inst.member_limit;
  const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso)) : "");

  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    setVersion((v) => v + 1);
  };

  async function patch(m: Member, body: { role?: MemberRole; department?: string | null }) {
    setError(null);
    try {
      const next = await membersApi.update(m.id, body);
      setRows((prev) => prev.map((r) => (r.id === m.id ? next : r)));
      setNotice(t.saved);
    } catch (e) {
      setError(errorText(e, c.loadError));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{inst ? t.count(inst.members_count, inst.member_limit) : "…"}</p>
        <Button onClick={() => setDialog({ kind: "add" })} disabled={full}>
          <PlusIcon className="size-4" />
          {t.add}
        </Button>
      </div>
      {full && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{t.full}</p>}

      <div aria-live="polite" className="space-y-3">
        <Notice message={notice} />
        <ErrorNote message={error} />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div role="tablist" className="flex flex-wrap gap-2">
          {(["active", "pending", "rejected"] as View[]).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                setPage(1);
              }}
              className={`rounded-full border px-4 py-1.5 text-sm transition-colors ${
                view === v ? "border-primary bg-primary text-white" : "border-line bg-white hover:bg-soft"
              }`}
            >
              {t.views[v]}
              {v === "pending" && !!inst?.pending_count && (
                <span className="ms-2 rounded-full bg-amber-100 px-1.5 text-xs text-amber-900">{inst.pending_count}</span>
              )}
            </button>
          ))}
        </div>
        <div className="ms-auto w-full sm:w-72">
          <Field
            label={t.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-line text-start text-muted">
            <tr>
              <th className="px-4 py-3 text-start font-medium">{t.cols.name}</th>
              <th className="px-4 py-3 text-start font-medium">{t.cols.role}</th>
              <th className="px-4 py-3 text-start font-medium">{t.cols.department}</th>
              <th className="px-4 py-3 text-start font-medium">{t.cols.date}</th>
              <th className="px-4 py-3 text-end font-medium">{t.cols.actions}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !rows.length && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  …
                </td>
              </tr>
            )}
            {!loading && !rows.length && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  {t.empty[view]}
                </td>
              </tr>
            )}
            {rows.map((m) => {
              const editable = view === "active" && m.role !== "admin";
              return (
                <tr key={m.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{m.user.full_name}</p>
                    <p dir="ltr" className="text-start text-xs text-muted">
                      {m.user.email}
                      {m.verified_email && m.verified_email !== m.user.email ? ` · ${m.verified_email}` : ""}
                    </p>
                    {view === "rejected" && m.note && <p className="mt-1 text-xs text-muted">{m.note}</p>}
                  </td>
                  <td className="px-4 py-3">
                    {editable && roles.length > 1 ? (
                      <select
                        aria-label={t.role}
                        value={m.role}
                        onChange={(e) => patch(m, { role: e.target.value as MemberRole })}
                        className="rounded-lg border border-line bg-white px-2 py-1.5"
                      >
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {t.roles[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge tone={m.role === "admin" ? "blue" : m.role === "lecturer" ? "green" : "gray"}>{t.roles[m.role]}</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {editable ? (
                      <select
                        aria-label={t.department}
                        value={m.department?.id ?? ""}
                        onChange={(e) => patch(m, { department: e.target.value || null })}
                        className="max-w-48 rounded-lg border border-line bg-white px-2 py-1.5"
                      >
                        <option value="">{t.noDepartment}</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      (m.department?.name ?? <span className="text-muted">—</span>)
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{date(m.decided_at ?? m.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {view === "pending" && (
                        <>
                          <Button size="sm" onClick={() => setDialog({ kind: "approve", member: m })}>
                            {t.approve}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "reject", member: m })}>
                            {t.reject}
                          </Button>
                        </>
                      )}
                      {editable && (
                        <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "remove", member: m })}>
                          {t.remove}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />

      {dialog?.kind === "add" && (
        <AddDialog
          roles={roles}
          departments={departments}
          onClose={() => setDialog(null)}
          onDone={(m) => (m.temporary_password ? (setVersion((v) => v + 1), setDialog({ kind: "password", member: m })) : done(t.added))}
        />
      )}
      {dialog?.kind === "password" && (
        <Dialog
          title={t.addTitle}
          error={null}
          pending={false}
          confirmLabel="OK"
          cancelLabel={t.cancel}
          pendingLabel={t.saving}
          onSubmit={() => done(t.added)}
          onClose={() => done(t.added)}
        >
          <p className="text-sm">{t.created}</p>
          <p dir="ltr" className="rounded-lg bg-soft px-3 py-2 text-start font-mono text-sm">
            {dialog.member.user.email}
            <br />
            {dialog.member.temporary_password}
          </p>
        </Dialog>
      )}
      {dialog?.kind === "approve" && (
        <ApproveDialog member={dialog.member} roles={roles} departments={departments} onClose={() => setDialog(null)} onDone={() => done(t.approved)} />
      )}
      {dialog?.kind === "reject" && <RejectDialog member={dialog.member} onClose={() => setDialog(null)} onDone={() => done(t.rejectedDone)} />}
      {dialog?.kind === "remove" && <RemoveDialog member={dialog.member} onClose={() => setDialog(null)} onDone={() => done(t.removed)} />}
    </div>
  );
}

function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, fallback: string) => {
    setPending(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, fallback));
      setPending(false);
    }
  };
  return { pending, error, run };
}

function DepartmentSelect({ departments, value, onChange }: { departments: Department[]; value: string; onChange: (v: string) => void }) {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  if (!departments.length) return null;
  return (
    <Select label={t.department} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t.noDepartment}</option>
      {departments.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </Select>
  );
}

function AddDialog({
  roles,
  departments,
  onClose,
  onDone,
}: {
  roles: MemberRole[];
  departments: Department[];
  onClose: () => void;
  onDone: (m: Member) => void;
}) {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>(roles[0]);
  const [department, setDepartment] = useState("");
  const { pending, error, run } = useAction();
  return (
    <Dialog
      title={t.addTitle}
      error={error}
      pending={pending}
      confirmLabel={t.add}
      cancelLabel={t.cancel}
      pendingLabel={t.saving}
      confirmDisabled={!email.trim()}
      onClose={onClose}
      onSubmit={() =>
        run(async () => {
          let m = await membersApi.add({ email: email.trim(), full_name: name.trim() || undefined, role });
          if (department) m = { ...(await membersApi.update(m.id, { department })), temporary_password: m.temporary_password };
          onDone(m);
        }, t.addTitle)
      }
    >
      <p className="text-sm text-muted">{t.addText}</p>
      <Field label={t.email} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
      <Field label={t.fullName} value={name} onChange={(e) => setName(e.target.value)} maxLength={150} />
      {roles.length > 1 && (
        <Select label={t.role} value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {t.roles[r]}
            </option>
          ))}
        </Select>
      )}
      <DepartmentSelect departments={departments} value={department} onChange={setDepartment} />
    </Dialog>
  );
}

function ApproveDialog({
  member,
  roles,
  departments,
  onClose,
  onDone,
}: {
  member: Member;
  roles: MemberRole[];
  departments: Department[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const [role, setRole] = useState<MemberRole>(roles.includes(member.role) ? member.role : roles[0]);
  const [department, setDepartment] = useState("");
  const { pending, error, run } = useAction();
  return (
    <Dialog
      title={t.approve}
      subtitle={member.verified_email || member.user.email}
      error={error}
      pending={pending}
      confirmLabel={t.approve}
      cancelLabel={t.cancel}
      pendingLabel={t.saving}
      onClose={onClose}
      onSubmit={() =>
        run(async () => {
          await membersApi.approve(member.id, { role, department: department || null });
          onDone();
        }, t.approve)
      }
    >
      <p className="text-sm font-medium">{member.user.full_name}</p>
      {roles.length > 1 && (
        <Select label={t.role} value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {t.roles[r]}
            </option>
          ))}
        </Select>
      )}
      <DepartmentSelect departments={departments} value={department} onChange={setDepartment} />
    </Dialog>
  );
}

function RejectDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  return (
    <Dialog
      title={t.rejectTitle}
      subtitle={member.verified_email || member.user.email}
      error={error}
      pending={pending}
      danger
      confirmLabel={t.reject}
      cancelLabel={t.cancel}
      pendingLabel={t.saving}
      confirmDisabled={!reason.trim()}
      onClose={onClose}
      onSubmit={() =>
        run(async () => {
          await membersApi.reject(member.id, reason.trim());
          onDone();
        }, t.reject)
      }
    >
      <TextArea label={t.reason} value={reason} onChange={(e) => setReason(e.target.value)} required />
    </Dialog>
  );
}

function RemoveDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const { locale } = useLocale();
  const t = KINDS_TEXT[locale].admin;
  const { pending, error, run } = useAction();
  return (
    <Dialog
      title={t.removeTitle}
      subtitle={member.user.email}
      body={t.removeText}
      error={error}
      pending={pending}
      danger
      confirmLabel={t.remove}
      cancelLabel={t.cancel}
      pendingLabel={t.saving}
      onClose={onClose}
      onSubmit={() =>
        run(async () => {
          await membersApi.remove(member.id);
          onDone();
        }, t.remove)
      }
    />
  );
}
