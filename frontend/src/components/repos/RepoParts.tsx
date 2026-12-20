"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { RepoIcon } from "@/components/icons";
import { Button, ErrorNote, Input, buttonClass } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { REPO_STATUSES, formatDate, type RepoInput, type RepoStatus, type Repository } from "@/lib/repositories";

const BADGE: Record<RepoStatus, string> = {
  active: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  draft: "bg-highlight/70 text-primary-hover ring-accent/30",
  archived: "bg-soft text-muted ring-line",
};

export function StatusBadge({ status }: { status: RepoStatus }) {
  const { t } = useLocale();
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE[status]}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t.repos.status[status]}
    </span>
  );
}

export function RepoCard({ repo }: { repo: Repository }) {
  const { t, locale } = useLocale();
  return (
    <article className="group relative flex flex-col rounded-xl border border-line bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift motion-reduce:transform-none">
      <div className="flex items-start justify-between gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-tint text-primary-hover transition-colors group-hover:bg-accent group-hover:text-on-accent">
          <RepoIcon className="size-5" />
        </span>
        <StatusBadge status={repo.status} />
      </div>
      <h3 className="mt-4 line-clamp-1 font-display text-lg">
        <Link href={`/repositories/${repo.id}`} className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent">
          {repo.name}
        </Link>
      </h3>
      <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{repo.description || t.repos.noDescription}</p>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line-soft pt-4">
        <p className="text-xs text-muted">{t.overview.updated(formatDate(repo.updated_at, locale))}</p>
        <span aria-hidden className={buttonClass("outline", "sm", "relative group-hover:border-accent/50")}>
          {t.repos.view}
        </span>
      </div>
    </article>
  );
}

/** Name / description / status fields, used for both "create" and "edit". */
export function RepoForm({
  initial,
  submitLabel,
  pendingLabel,
  onSubmit,
  onCancel,
}: {
  initial?: RepoInput;
  submitLabel: string;
  pendingLabel: string;
  onSubmit: (data: RepoInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (!name) {
      setError(t.repos.nameRequired);
      return;
    }
    setError(null);
    setPending(true);
    try {
      await onSubmit({
        name,
        description: String(form.get("description") ?? "").trim(),
        status: String(form.get("status")) as RepoStatus,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setPending(false);
    }
  }

  const fieldClass =
    "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] text-primary outline-none transition duration-150 placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight";

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Input
        label={t.repos.name}
        id={`${id}-name`}
        name="name"
        defaultValue={initial?.name}
        placeholder={t.repos.namePlaceholder}
        maxLength={200}
        required
        autoFocus
      />
      <label htmlFor={`${id}-desc`} className="block">
        <span className="mb-1.5 block text-sm font-medium text-primary">{t.repos.description}</span>
        <textarea
          id={`${id}-desc`}
          name="description"
          rows={3}
          defaultValue={initial?.description}
          placeholder={t.repos.descriptionPlaceholder}
          className={`${fieldClass} resize-y`}
        />
      </label>
      <label htmlFor={`${id}-status`} className="block">
        <span className="mb-1.5 block text-sm font-medium text-primary">{t.repos.statusLabel}</span>
        <select id={`${id}-status`} name="status" defaultValue={initial?.status ?? "draft"} className={fieldClass}>
          {REPO_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t.repos.status[s]}
            </option>
          ))}
        </select>
      </label>
      <ErrorNote message={error} />
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={pending}>
            {t.repos.cancel}
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Accessible modal dialog built on the native <dialog> element. */
export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-line bg-surface p-0 text-primary shadow-lift backdrop:bg-ink/50"
    >
      {open && (
        <div className="p-6">
          <h2 id={titleId} className="font-display text-xl">
            {title}
          </h2>
          <div className="mt-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
