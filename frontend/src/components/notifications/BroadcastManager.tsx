"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText } from "@/components/admin/AdminKit";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE, type Paginated } from "@/lib/admin-api";
import { institutionsApi } from "@/lib/admin-org-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { broadcastApi, type Audience, type Broadcast, type BroadcastScope } from "@/lib/notify-api";
import { RN_TEXT } from "@/lib/rn-text";

const USER_ROLES = ["student", "researcher", "lecturer", "inst_admin", "super_admin"] as const;
const MEMBER_ROLES = ["student", "lecturer", "admin"] as const;

interface Person {
  id: string;
  full_name: string;
  email: string;
}

/** Search people the sender may notify: anyone (platform) or own members (university). */
async function findPeople(scope: BroadcastScope, term: string): Promise<Person[]> {
  const q = encodeURIComponent(term);
  if (scope === "platform") {
    const d = await api<Paginated<Person>>(`/admin/users?search=${q}&status=active&page_size=8`);
    return d.results.map((u) => ({ id: u.id, full_name: u.full_name, email: u.email }));
  }
  const d = await api<Paginated<{ user: Person }>>(`/institution/members?search=${q}&page_size=8`);
  return d.results.map((m) => m.user);
}

function PeoplePicker({
  scope,
  value,
  onChange,
}: {
  scope: BroadcastScope;
  value: Person[];
  onChange: (p: Person[]) => void;
}) {
  const { locale } = useLocale();
  const b = RN_TEXT[locale].broadcast;
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<Person[] | null>(null);

  useEffect(() => {
    const t = term.trim();
    let live = true;
    const id = setTimeout(() => {
      if (t.length < 2) {
        setFound(null);
        return;
      }
      findPeople(scope, t)
        .then((r) => live && setFound(r))
        .catch(() => live && setFound([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [term, scope]);

  const chosen = new Set(value.map((p) => p.id));
  return (
    <div>
      <Field
        label={b.fields.users}
        hint={b.fields.usersHint}
        value={term}
        placeholder={b.searchPeople}
        onChange={(e) => setTerm(e.target.value)}
      />
      {found && (
        <ul className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-line bg-white">
          {found.length === 0 && <li className="px-3 py-2 text-sm text-muted">{b.noMatches}</li>}
          {found.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={chosen.has(p.id)}
                onClick={() => onChange([...value, p])}
                className="flex w-full flex-col items-start px-3 py-2 text-start text-sm hover:bg-soft disabled:opacity-50"
              >
                <span className="font-medium">{p.full_name || p.email}</span>
                <span className="text-xs text-muted" dir="ltr">
                  {p.email}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length > 0 && (
        <div className="mt-3">
          <p className="text-xs text-muted">{b.selected(value.length)}</p>
          <ul className="mt-1.5 flex flex-wrap gap-2">
            {value.map((p) => (
              <li key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-soft px-3 py-1 text-sm">
                {p.full_name || p.email}
                <button
                  type="button"
                  aria-label={`${b.remove}: ${p.full_name || p.email}`}
                  onClick={() => onChange(value.filter((x) => x.id !== p.id))}
                  className="text-muted hover:text-primary"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const EMPTY = { title: "", body: "", link: "", audience: "all" as Audience, role: "", institution: "" };

/** Compose and send announcements, then see who read them and withdraw if needed. */
export function BroadcastManager({ scope }: { scope: BroadcastScope }) {
  const { locale, t } = useLocale();
  const b = RN_TEXT[locale].broadcast;
  const c = ORG_TEXT[locale].common;
  const platform = scope === "platform";

  const [form, setForm] = useState(() => ({ ...EMPTY, audience: (platform ? "all" : "institution") as Audience }));
  const [people, setPeople] = useState<Person[]>([]);
  const [unis, setUnis] = useState<{ id: string; name: string }[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const [rows, setRows] = useState<Broadcast[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [listError, setListError] = useState<string | null>(null);
  const [retracting, setRetracting] = useState<Broadcast | null>(null);
  const [retractError, setRetractError] = useState<string | null>(null);

  const load = useCallback(() => {
    broadcastApi
      .list(scope, page, PAGE_SIZE)
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setListError(null);
      })
      .catch((e) => setListError(errorText(e, c.loadError)));
  }, [scope, page, c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  useEffect(() => {
    if (!platform) return;
    const id = setTimeout(() => {
      institutionsApi
        .list({ status: "approved", page: 1, page_size: 100 })
        .then((d) => setUnis(d.results.map((u) => ({ id: u.id, name: u.name }))))
        .catch(() => setUnis([]));
    }, 0);
    return () => clearTimeout(id);
  }, [platform]);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const ready =
    form.title.trim() &&
    form.body.trim() &&
    (form.audience !== "role" || form.role) &&
    (form.audience !== "institution" || !platform || form.institution) &&
    (form.audience !== "users" || people.length > 0);

  const send = () => {
    setPending(true);
    setFormError(null);
    broadcastApi
      .send(scope, {
        title: form.title.trim(),
        body: form.body.trim(),
        link: form.link.trim(),
        audience: form.audience,
        role: form.audience === "role" || form.audience === "institution" ? form.role : "",
        institution: platform && form.audience === "institution" ? form.institution : null,
        user_ids: form.audience === "users" ? people.map((p) => p.id) : [],
      })
      .then((res) => {
        setConfirming(false);
        setDone(b.done.sent(res.recipients_count));
        setForm({ ...EMPTY, audience: platform ? "all" : "institution" });
        setPeople([]);
        if (page === 1) load();
        else setPage(1);
      })
      .catch((e) => setFormError(errorText(e, c.loadError)))
      .finally(() => setPending(false));
  };

  const retract = () => {
    if (!retracting) return;
    setPending(true);
    setRetractError(null);
    broadcastApi
      .retract(scope, retracting.id)
      .then(() => {
        setRetracting(null);
        setDone(b.done.retracted);
        load();
      })
      .catch((e) => setRetractError(errorText(e, c.loadError)))
      .finally(() => setPending(false));
  };

  const audienceLabel = (x: Broadcast) => {
    if (x.audience === "role") return `${b.audience.role}: ${t.roles[x.role as keyof typeof t.roles] ?? x.role}`;
    if (x.audience === "institution") {
      const who = platform ? x.institution?.name ?? b.audience.institution : b.audience.myInstitution;
      const role = x.role ? ` · ${b.memberRoles[x.role as keyof typeof b.memberRoles] ?? x.role}` : "";
      return who + role;
    }
    return b.audience[x.audience];
  };
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const audiences: Audience[] = platform ? ["all", "role", "institution", "users"] : ["institution", "users"];

  return (
    <div className="space-y-8">
      <Notice message={done} />

      <Card className="p-5 sm:p-6">
        <h2 className="font-display text-xl">{b.compose}</h2>
        <form
          className="mt-4 grid gap-4 lg:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) {
              setDone(null);
              setFormError(null);
              setConfirming(true);
            }
          }}
        >
          <div className="space-y-4">
            <Field label={b.fields.title} value={form.title} maxLength={150} required onChange={(e) => set({ title: e.target.value })} />
            <TextArea label={b.fields.body} value={form.body} rows={5} maxLength={2000} required onChange={(e) => set({ body: e.target.value })} />
            <Field
              label={b.fields.link}
              hint={b.fields.linkHint}
              value={form.link}
              maxLength={300}
              dir="ltr"
              placeholder="/research"
              onChange={(e) => set({ link: e.target.value })}
            />
          </div>
          <div className="space-y-4">
            <Select
              label={b.fields.audience}
              value={form.audience}
              onChange={(e) => set({ audience: e.target.value as Audience, role: "" })}
            >
              {audiences.map((a) => (
                <option key={a} value={a}>
                  {!platform && a === "institution" ? b.audience.myInstitution : b.audience[a]}
                </option>
              ))}
            </Select>

            {form.audience === "role" && (
              <Select label={b.fields.role} value={form.role} required onChange={(e) => set({ role: e.target.value })}>
                <option value="">{c.choose}</option>
                {USER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t.roles[r]}
                  </option>
                ))}
              </Select>
            )}

            {form.audience === "institution" && platform && (
              <Select label={b.fields.institution} value={form.institution} required onChange={(e) => set({ institution: e.target.value })}>
                <option value="">{b.chooseUniversity}</option>
                {unis.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            )}

            {form.audience === "institution" && (
              <Select label={b.fields.memberRole} value={form.role} onChange={(e) => set({ role: e.target.value })}>
                <option value="">{b.memberRoles.all}</option>
                {MEMBER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {b.memberRoles[r]}
                  </option>
                ))}
              </Select>
            )}

            {form.audience === "users" && <PeoplePicker scope={scope} value={people} onChange={setPeople} />}

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={!ready}>
                {b.send}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      <section>
        <h2 className="font-display text-xl">{b.sentTitle}</h2>
        <ErrorNote message={listError} />
        <Card className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-start font-medium">{b.cols.title}</th>
                <th scope="col" className="px-3 py-3 text-start font-medium">{b.cols.audience}</th>
                <th scope="col" className="px-3 py-3 text-end font-medium">{b.cols.reach}</th>
                <th scope="col" className="px-3 py-3 text-start font-medium">{b.cols.sent}</th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  <span className="sr-only">{c.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id} className="border-b border-line-soft align-top last:border-0">
                  <td className="max-w-[320px] px-4 py-3">
                    <p className="font-medium">{x.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-muted">{x.body}</p>
                  </td>
                  <td className="px-3 py-3">{audienceLabel(x)}</td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {x.read_count} / {x.recipients_count}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-muted">
                    {dateFmt.format(new Date(x.created_at))}
                    {x.sent_by && <span className="block text-xs">{x.sent_by.full_name}</span>}
                  </td>
                  <td className="px-4 py-3 text-end">
                    {x.retracted_at ? (
                      <Badge tone="gray">{b.retracted}</Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setRetractError(null);
                          setRetracting(x);
                        }}
                      >
                        {b.retract}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && !listError && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    {b.empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
        <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />
      </section>

      {confirming && (
        <Dialog
          title={b.confirmTitle}
          body={b.confirmBody}
          error={formError}
          pending={pending}
          confirmLabel={b.send}
          cancelLabel={c.cancel}
          pendingLabel={b.sending}
          onSubmit={send}
          onClose={() => setConfirming(false)}
        >
          <div className="rounded-lg border border-line bg-soft p-3 text-sm">
            <p className="font-medium">{form.title}</p>
            <p className="mt-1 whitespace-pre-line text-muted">{form.body}</p>
            <p className="mt-2 text-xs text-muted">
              {b.fields.audience}:{" "}
              {form.audience === "users"
                ? b.selected(people.length)
                : !platform && form.audience === "institution"
                  ? b.audience.myInstitution
                  : b.audience[form.audience]}
            </p>
          </div>
        </Dialog>
      )}

      {retracting && (
        <Dialog
          title={b.retractTitle(retracting.title)}
          body={b.retractBody}
          error={retractError}
          pending={pending}
          danger
          confirmLabel={b.retract}
          cancelLabel={c.cancel}
          pendingLabel={c.saving}
          onSubmit={retract}
          onClose={() => setRetracting(null)}
        />
      )}
    </div>
  );
}
