"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Dialog, Field, Notice, Pager, Select, TextArea, errorText, type Tone } from "@/components/admin/AdminKit";
import { RowMenu } from "@/components/admin/RowMenu";
import { CloseIcon } from "@/components/icons";
import { ErrorNote, buttonClass } from "@/components/ui";
import { adminFormsApi, previewUrl, type AdminFormDetail, type AdminFormRow, type AdminFormsSummary, type FormHealth, type FormIssue, type FormStatus } from "@/lib/admin-forms-api";
import { ADMIN_FORMS_TEXT } from "@/lib/admin-forms-text";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { CLIENTS_TEXT } from "@/lib/clients-text";
import { useLocale } from "@/lib/locale";

const PAGE_SIZE = 20;
const STATUS_TONE: Record<FormStatus, Tone> = { draft: "gray", published: "green", closed: "amber" };
const ISSUE_TONE: Record<FormIssue, Tone> = {
  limit_reached: "red",
  near_limit: "amber",
  held: "amber",
  no_questions: "amber",
  owner_inactive: "red",
  over_form_limit: "amber",
};
const HEALTH: FormHealth[] = ["issues", "ok", "limit_reached", "near_limit", "held", "no_questions", "owner_inactive", "over_form_limit"];

type Action = "view" | "preview" | "close" | "reopen" | "release" | "csv" | "delete";

/** Super Admin → Forms: every form, its owner, how close it is to its limits, and what needs attention. */
export default function AdminFormsPage() {
  const { locale } = useLocale();
  const ft = ADMIN_FORMS_TEXT[locale];
  const [status, setStatus] = useState<FormStatus | "">("");
  const [health, setHealth] = useState<FormHealth | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminFormRow[] | null>(null);
  const [count, setCount] = useState(0);
  const [summary, setSummary] = useState<AdminFormsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<AdminFormRow | null>(null);
  const [confirm, setConfirm] = useState<{ action: "close" | "delete"; row: AdminFormRow } | null>(null);
  const loadError = ORG_TEXT[locale].common.loadError;

  const load = useCallback(() => {
    setLoading(true);
    adminFormsApi
      .list({ status, health, search: search.trim(), page, page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setSummary(d.summary);
        setError(null);
      })
      .catch((e) => setError(errorText(e, loadError)))
      .finally(() => setLoading(false));
  }, [status, health, search, page, loadError]);

  useEffect(() => {
    const id = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, search]);

  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  async function run(action: Action, row: AdminFormRow) {
    setNotice(null);
    setError(null);
    try {
      if (action === "view") return setOpen(row);
      if (action === "preview") return void window.open(previewUrl(row.share_slug), "_blank", "noopener");
      if (action === "close" || action === "delete") return setConfirm({ action, row });
      if (action === "csv") return await adminFormsApi.exportCsv(row.id, row.title);
      if (action === "reopen") {
        await adminFormsApi.reopen(row.id);
        setNotice(ft.done.reopened);
      }
      if (action === "release") {
        const res = await adminFormsApi.releaseHeld(row.id);
        setNotice(res.released ? ft.done.released(res.released) : ft.done.releasedNone);
      }
      load();
    } catch (e) {
      setError(errorText(e, loadError));
    }
  }

  type Tile = { label: string; value: number; tone?: string; health?: FormHealth | ""; status?: FormStatus };
  const warn = (n: number, color: string) => (n ? color : "");
  const tiles: Tile[] = summary
    ? [
        { label: ft.tiles.forms, value: summary.forms, health: "" },
        { label: ft.tiles.published, value: summary.published, status: "published" },
        { label: ft.tiles.responses, value: summary.responses },
        { label: ft.tiles.limit, value: summary.limit_reached, health: "limit_reached", tone: warn(summary.limit_reached, "text-red-700") },
        { label: ft.tiles.near, value: summary.near_limit, health: "near_limit", tone: warn(summary.near_limit, "text-amber-700") },
        { label: ft.tiles.held, value: summary.held, health: "held", tone: warn(summary.held, "text-amber-700") },
        { label: ft.tiles.issues, value: summary.with_issues, health: "issues", tone: warn(summary.with_issues, "text-red-700") },
      ]
    : [];
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const date = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : ft.none);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{ft.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{ft.subtitle}</p>

      {/* Tiles double as shortcuts: click one to filter the table. */}
      <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map((tile) => {
          const clickable = tile.health !== undefined || tile.status !== undefined;
          const selected = tile.status !== undefined ? status === tile.status : tile.health ? health === tile.health : false;
          const body = (
            <>
              <p className="text-xs text-muted">{tile.label}</p>
              <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${tile.tone ?? ""}`}>{tile.value}</p>
            </>
          );
          if (!clickable) {
            return (
              <div key={tile.label} className="rounded-xl border border-line bg-white p-4">
                {body}
              </div>
            );
          }
          return (
            <button
              key={tile.label}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                if (tile.status !== undefined) {
                  reset(setStatus)(selected ? "" : tile.status);
                } else {
                  setStatus("");
                  reset(setHealth)(selected ? "" : (tile.health ?? ""));
                }
              }}
              className={`rounded-xl border bg-white p-4 text-start transition-colors hover:border-primary-hover ${selected ? "border-primary-hover ring-2 ring-highlight" : "border-line"}`}
            >
              {body}
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-[200px_260px_1fr]">
        <Select label={ft.filters.status} value={status} onChange={(e) => reset(setStatus)(e.target.value as FormStatus | "")}>
          <option value="">{ft.filters.anyStatus}</option>
          {(["published", "draft", "closed"] as const).map((s) => (
            <option key={s} value={s}>
              {ft.status[s]}
            </option>
          ))}
        </Select>
        <Select label={ft.filters.health} value={health} onChange={(e) => reset(setHealth)(e.target.value as FormHealth | "")}>
          <option value="">{ft.filters.anyHealth}</option>
          {HEALTH.map((h) => (
            <option key={h} value={h}>
              {ft.health[h]}
            </option>
          ))}
        </Select>
        <Field label={ft.filters.search} value={search} placeholder={ft.filters.searchPlaceholder} onChange={(e) => reset(setSearch)(e.target.value)} />
      </div>

      <div className="mt-4 space-y-2" aria-live="polite">
        <ErrorNote message={error} />
        <Notice message={notice} />
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-white">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-line bg-surface text-xs uppercase tracking-wide text-muted rtl:tracking-normal">
            <tr>
              {[ft.cols.form, ft.cols.owner, ft.cols.responses, ft.cols.last, ft.cols.problems, ""].map((h, i) => (
                <th key={i} className="px-4 py-3 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={loading ? "opacity-60" : ""}>
            {rows?.map((r) => (
              <tr key={r.id} className="border-b border-line align-top last:border-0 hover:bg-soft/60">
                <td className="px-4 py-3">
                  <button type="button" onClick={() => run("view", r)} className="text-start font-medium text-primary hover:text-primary-hover hover:underline">
                    {r.title}
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_TONE[r.status]}>{ft.status[r.status]}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {ft.updated}: {date(r.updated_at)}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium">{r.owner.name}</p>
                  <p className="text-xs text-muted" dir="ltr">
                    {r.owner.email}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    <Badge tone={r.owner.segment === "industry" ? "amber" : "blue"}>{CLIENTS_TEXT[locale].segment[r.owner.segment]}</Badge>
                    <span className="text-muted">{r.plan ?? ft.noPlan}</span>
                  </p>
                </td>
                <td className="w-40 px-4 py-3">
                  <p className="font-semibold tabular-nums">{r.responses}</p>
                  <p className="mt-1 text-xs text-muted">{ft.detail.monthShort}</p>
                  <QuotaBar used={r.month_used} quota={r.quota} noLimit={ft.noLimit} />
                  {r.held > 0 && <p className="mt-1 text-xs font-medium text-amber-700">{ft.heldN(r.held)}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted">{date(r.last_response_at)}</td>
                <td className="px-4 py-3">
                  {r.issues.length === 0 ? (
                    <Badge tone="green">{ft.ok}</Badge>
                  ) : (
                    <div className="flex max-w-[180px] flex-wrap gap-1.5">
                      {r.issues.map((i) => (
                        <Badge key={i} tone={ISSUE_TONE[i]}>
                          {ft.health[i]}
                        </Badge>
                      ))}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-end">
                  <RowMenu
                    label={ft.actions.menu}
                    items={actionsFor(r).map((key) => ({
                      key,
                      label: ft.actions[key],
                      danger: key === "delete" || key === "close",
                      separated: key === "delete",
                    }))}
                    onPick={(a) => run(a, r)}
                  />
                </td>
              </tr>
            ))}
            {rows && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  {ft.empty}
                </td>
              </tr>
            )}
            {!rows && loading && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  …
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager
        page={page}
        count={count}
        pageSize={PAGE_SIZE}
        onPage={setPage}
        labels={ORG_TEXT[locale].common}
      />

      {open && <FormDrawer row={open} onClose={() => setOpen(null)} />}
      {confirm && (
        <ConfirmDialog
          action={confirm.action}
          row={confirm.row}
          onClose={() => setConfirm(null)}
          onDone={(message) => {
            setConfirm(null);
            setNotice(message);
            load();
          }}
        />
      )}
    </div>
  );
}

function actionsFor(r: AdminFormRow): Action[] {
  const out: Action[] = ["preview", "view"];
  if (r.status === "published") out.push("close");
  if (r.status === "closed") out.push("reopen");
  if (r.held > 0) out.push("release");
  out.push("csv", "delete");
  return out;
}

/** The owner's responses this month against their monthly limit: blue, amber from 80%, red at the limit. */
function QuotaBar({ used, quota, noLimit }: { used: number; quota: number | null; noLimit: string }) {
  const share = quota ? Math.min(1, used / quota) : 0;
  const color = !quota ? "bg-accent" : share >= 1 ? "bg-red-600" : share >= 0.8 ? "bg-amber-500" : "bg-accent";
  return (
    <div>
      <p className="tabular-nums" dir="ltr">
        <span className="font-semibold">{used}</span>
        <span className="text-muted"> / {quota ?? noLimit}</span>
      </p>
      {quota !== null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-soft" role="presentation">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(share * 100, used ? 4 : 0)}%` }} />
        </div>
      )}
    </div>
  );
}

function ConfirmDialog({
  action,
  row,
  onClose,
  onDone,
}: {
  action: "close" | "delete";
  row: AdminFormRow;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { locale } = useLocale();
  const ft = ADMIN_FORMS_TEXT[locale];
  const d = ft.dialogs;
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      if (action === "close") await adminFormsApi.close(row.id, reason.trim());
      else await adminFormsApi.remove(row.id, reason.trim());
      onDone(action === "close" ? ft.done.closed : ft.done.deleted);
    } catch (e) {
      setError(errorText(e, ORG_TEXT[locale].common.loadError));
      setPending(false);
    }
  }

  return (
    <Dialog
      title={action === "close" ? d.closeTitle : d.deleteTitle}
      subtitle={`${row.title} · ${row.owner.email}`}
      body={action === "close" ? d.closeBody : d.deleteBody}
      error={error}
      pending={pending}
      danger
      confirmLabel={action === "close" ? d.confirmClose : d.confirmDelete}
      cancelLabel={d.cancel}
      pendingLabel={d.working}
      confirmDisabled={reason.trim().length < 3}
      onSubmit={submit}
      onClose={onClose}
    >
      <div>
        <TextArea label={d.reason} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
        <p className="mt-1 text-xs text-muted">{d.reasonHint}</p>
      </div>
    </Dialog>
  );
}

function FormDrawer({ row, onClose }: { row: AdminFormRow; onClose: () => void }) {
  const { locale } = useLocale();
  const ft = ADMIN_FORMS_TEXT[locale];
  const d = ft.detail;
  const [data, setData] = useState<AdminFormDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminFormsApi
      .detail(row.id)
      .then(setData)
      .catch((e) => setError(errorText(e, ORG_TEXT[locale].common.loadError)));
  }, [row.id, locale]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const date = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : ft.none);
  const yesNo = (v: boolean) => (v ? d.yes : d.no);
  const peak = Math.max(1, ...(data?.responses_by_day.map((x) => x.count) ?? [1]));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label={d.close} onClick={onClose} className="absolute inset-0 bg-primary/40" />
      <aside role="dialog" aria-modal="true" aria-label={row.title} className="relative flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-white shadow-lift">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-5">
          <div className="min-w-0">
            <Badge tone={STATUS_TONE[row.status]}>{ft.status[row.status]}</Badge>
            <h2 className="mt-2 truncate font-display text-2xl">{row.title}</h2>
            <p className="truncate text-sm text-muted">
              {row.owner.name} · <span dir="ltr">{row.owner.email}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={d.close} className="grid size-9 shrink-0 place-items-center rounded-full border border-line hover:bg-soft">
            <CloseIcon className="size-4" />
          </button>
        </header>

        <div className="space-y-6 px-6 py-6">
          <ErrorNote message={error} />
          {!data && !error && <p className="text-muted">…</p>}
          <a href={previewUrl(row.share_slug)} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "md")}>
            {d.openPublic}
          </a>
          {data && (
            <>
              {data.issues.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.issues.map((i) => (
                    <Badge key={i} tone={ISSUE_TONE[i]}>
                      {ft.health[i]}
                    </Badge>
                  ))}
                </div>
              )}
              {data.description && <p className="text-sm text-muted">{data.description}</p>}

              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {(
                  [
                    [d.plan, data.plan ?? ft.noPlan],
                    [d.formsUsed, `${data.owner_forms} / ${data.max_forms ?? ft.noLimit}`],
                    [d.quota, <QuotaBar key="q" used={data.month_used} quota={data.quota} noLimit={ft.noLimit} />],
                    [ft.cols.questions, `${data.questions} · ${d.sections}: ${data.sections}`],
                    [d.created, date(data.created_at)],
                    [d.published, date(data.published_at)],
                    [d.lastResponse, date(data.last_response_at)],
                    [d.files, String(data.files)],
                  ] as [string, React.ReactNode][]
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="mt-0.5">{v}</dd>
                  </div>
                ))}
              </dl>

              <section className="border-t border-line pt-5">
                <h3 className="text-sm font-semibold">{d.last14}</h3>
                <div className="mt-3 flex h-24 items-end gap-1" dir="ltr">
                  {data.responses_by_day.map((x) => (
                    <div key={x.date} className="group relative flex-1" title={`${fmt.format(new Date(x.date))}: ${x.count}`}>
                      <div className="rounded-t bg-accent/80 group-hover:bg-accent" style={{ height: `${Math.max((x.count / peak) * 96, x.count ? 4 : 1)}px` }} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="border-t border-line pt-5">
                <h3 className="text-sm font-semibold">{d.settings}</h3>
                <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {(
                    [
                      [d.collectEmails, data.settings.collect_emails !== "off"],
                      [d.oneResponse, data.settings.limit_one_response],
                      [d.signIn, data.settings.require_sign_in],
                      [d.publicLink, data.settings.public_link],
                    ] as [string, boolean][]
                  ).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3 border-b border-line-soft py-1.5">
                      <dt className="text-muted">{k}</dt>
                      <dd className="font-medium">{yesNo(v)}</dd>
                    </div>
                  ))}
                </dl>

              </section>

              <section className="border-t border-line pt-5">
                <h3 className="text-sm font-semibold">
                  {d.questions} ({data.question_list.length})
                </h3>
                {data.question_list.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">{d.noneYet}</p>
                ) : (
                  <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-sm">
                    {data.question_list.map((q, i) => (
                      <li key={i}>
                        {q.label || "—"} <span className="text-xs text-muted">· {q.type.replaceAll("_", " ")}</span>
                        {q.required && <span className="text-xs text-red-700"> · {d.required}</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className="border-t border-line pt-5">
                <h3 className="text-sm font-semibold">{d.collaborators}</h3>
                {data.collaborators.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">{d.noneYet}</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line text-sm">
                    {data.collaborators.map((c) => (
                      <li key={c.email} className="flex justify-between gap-3 py-2">
                        <span>
                          {c.name} <span className="text-xs text-muted" dir="ltr">{c.email}</span>
                        </span>
                        <span className="text-xs text-muted">{c.role}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
