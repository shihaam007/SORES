"use client";

import { DeleteToast, DeletedToast } from "@/components/forms/DeleteToast";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/forms/parts";
import { FormIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Button, ErrorNote } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { createForm, deleteForm, listForms, type FormLimits, type FormStatus, type FormSummaryRow } from "@/lib/forms-api";
import { FORMS_TEXT } from "@/lib/forms-text";
import { useLocale } from "@/lib/locale";

const STATUSES: FormStatus[] = ["draft", "published", "closed"];

export default function FormsPage() {
  const { locale } = useLocale();
  const t = FORMS_TEXT[locale];
  const router = useRouter();
  const [forms, setForms] = useState<FormSummaryRow[] | null>(null);
  const [limits, setLimits] = useState<FormLimits | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<FormStatus | "">("");
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [pending, setPending] = useState<FormSummaryRow | null>(null);
  const [deleted, setDeleted] = useState(false);
  const dismiss = useCallback(() => setDeleted(false), []);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  async function remove(form: FormSummaryRow) {
    if (deleting || form.role !== "owner") return;
    setDeleting(form.id);
    setError(null);
    try {
      await deleteForm(form.id);
      setDeleted(true);
      setForms(current => current?.filter(item => item.id !== form.id) ?? null);
      setLimits(current => current && { ...current, owned: Math.max(0, current.owned - 1) });
      setReload(value => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setPending(null);
      setDeleting(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      listForms({ search, status })
        .then((data) => {
          if (cancelled) return;
          setForms(data.results);
          setLimits(data.limits);
          setLoadError(false);
        })
        .catch(() => !cancelled && setLoadError(true));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, status, reload]);

  // Next.js keeps this page (and its state) while a form is open. Without this, "New form" is still
  // disabled from the last click when the person comes back to the list.
  useEffect(() => () => setCreating(false), []);

  const atLimit = limits?.max_forms != null && limits.owned >= limits.max_forms;

  async function create() {
    setError(null);
    setCreating(true);
    try {
      const form = await createForm(t.common.untitled);
      router.push(`/forms/${form.id}`);
    } catch (err) {
      setError(err instanceof ApiError && (err.data as { code?: string } | null)?.code === "form_limit" ? t.list.limitReached : err instanceof Error ? err.message : t.common.error);
      setCreating(false);
    }
  }

  const dateFmt = new Intl.DateTimeFormat(locale === "so" ? "en-GB" : locale, { dateStyle: "medium" });
  const filtering = search.trim() !== "" || status !== "";

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      {pending && <DeleteToast key={pending.id} t={t} title={pending.title} busy={!!deleting} cancel={() => setPending(null)} confirm={() => remove(pending)} />}
      {deleted && <DeletedToast t={t} close={dismiss} />}
      <PageHeader
        eyebrow={t.list.eyebrow}
        title={t.list.title}
        subtitle={t.list.subtitle}
        actions={
          <Button onClick={create} disabled={creating || atLimit}>
            <PlusIcon className="size-4" />
            {t.list.newForm}
          </Button>
        }
      />
      {limits?.max_forms != null && (
        <p className={`mt-3 text-sm ${atLimit ? "text-amber-800" : "text-muted"}`}>
          {atLimit ? t.list.limitReached : t.list.limit(limits.owned, limits.max_forms)}
        </p>
      )}
      {limits?.responses_per_month != null ? (
        <MonthUsage used={limits.responses_this_month} max={limits.responses_per_month} t={t} />
      ) : (
        limits && <p className="mt-3 text-sm text-muted">{t.list.monthUnlimited(limits.responses_this_month)}</p>
      )}
      <div className="mt-4">
        <ErrorNote message={error} />
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">{t.list.search}</span>
          <SearchIcon className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.list.search}
            className="w-full rounded-lg border border-line bg-white py-2.5 ps-10 pe-3.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
          />
        </label>
        <div role="group" aria-label={t.list.filter} className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-soft">
          {(["", ...STATUSES] as (FormStatus | "")[]).map((s) => (
            <button
              key={s || "all"}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover ${status === s ? "bg-highlight text-accent" : "text-muted hover:text-primary"}`}
            >
              {s ? t.status[s] : t.list.all}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {loadError && (
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <ErrorNote message={t.common.error} />
            <Button variant="outline" onClick={() => setReload((value) => value + 1)}>{t.common.retry}</Button>
          </div>
        )}
        {forms === null ? loadError ? null : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-xl bg-white/70" />
            ))}
          </div>
        ) : forms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-white p-10 text-center">
            <FormIcon className="mx-auto size-8 text-muted" />
            <p className="mx-auto mt-3 max-w-md text-muted">{filtering ? t.list.emptyFiltered : t.list.empty}</p>
            {!filtering && !atLimit && (
              <Button onClick={create} disabled={creating} className="mt-5">
                <PlusIcon className="size-4" />
                {t.list.newForm}
              </Button>
            )}
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {forms.map((f) => (
              <li key={f.id} className="group relative rounded-xl transition hover:-translate-y-0.5">
                <Link
                  href={`/forms/${f.id}?tab=questions`}
                  className="flex h-full flex-col rounded-xl border border-line bg-white p-5 shadow-soft transition hover:border-primary-hover/40 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-highlight text-accent">
                      <FormIcon className="size-5" />
                    </span>
                    <StatusBadge status={f.status} t={t} />
                  </div>
                  <h2 className="mt-4 line-clamp-2 font-display text-lg leading-snug" dir="auto">
                    {f.title}
                  </h2>
                  {f.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-muted" dir="auto">
                      {f.description}
                    </p>
                  )}
                  <div className="mt-auto pt-4 text-sm text-muted">
                    <p>
                      {t.list.responses(f.response_count)}
                      {f.held_count > 0 && <span className="text-amber-800"> · {t.list.held(f.held_count)}</span>}
                      {" · "}
                      {t.list.questions(f.question_count)}
                    </p>
                    <p className="mt-2 text-xs">
                      {f.role === "owner" ? t.list.updated(dateFmt.format(new Date(f.updated_at))) : `${t.list.sharedBy(f.owner.full_name)} · ${t.roles[f.role]}`}
                    </p>
                  </div>
                  {f.role !== "viewer" && (
                    <span className="mt-4 flex min-h-10 items-center gap-2 border-t border-line pt-3 pe-24 text-sm font-medium text-accent">
                      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                        <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4" />
                      </svg>
                      {t.common.edit}
                    </span>
                  )}
                </Link>
                {f.role === "owner" && (
                  <button type="button" disabled={deleting !== null} onClick={() => { dismiss(); setPending(f); }}
                    aria-label={t.common.delete + " " + f.title}
                    className="absolute end-3 bottom-4 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50">
                    <TrashIcon className="size-4" />
                    {deleting === f.id ? t.common.loading : t.common.delete}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** This month's valid responses across all my forms, against my plan's monthly limit. */
function MonthUsage({ used, max, t }: { used: number; max: number; t: (typeof FORMS_TEXT)["en"] }) {
  const full = used >= max;
  return (
    <div className="mt-3 max-w-md">
      <p className={`text-sm ${full ? "text-amber-800" : "text-muted"}`}>{full ? t.list.monthReached : t.list.monthUsage(used, max)}</p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className={`h-full rounded-full ${full ? "bg-amber-500" : "bg-accent"}`} style={{ width: `${Math.min(100, (used / Math.max(1, max)) * 100)}%` }} />
      </div>
    </div>
  );
}
