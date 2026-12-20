"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RepoIcon } from "@/components/icons";
import { RepoForm, StatusBadge } from "@/components/repos/RepoParts";
import { Button, Card, ErrorNote, buttonClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { deleteRepository, formatDate, getRepository, updateRepository, type Repository } from "@/lib/repositories";

export default function RepositoryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useLocale();
  const r = t.repos;
  const router = useRouter();
  const [repo, setRepo] = useState<Repository | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRepository(id)
      .then((data) => {
        if (cancelled) return;
        setRepo(data);
        setState("ready");
      })
      .catch((err) => !cancelled && setState(err instanceof ApiError && err.status === 404 ? "missing" : "error"));
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function remove() {
    if (!repo || !window.confirm(r.confirmDelete)) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteRepository(repo.id);
      router.replace("/repositories");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t.common.error);
      setDeleting(false);
    }
  }

  const back = (
    <Link href="/repositories" className="text-sm text-muted underline-offset-2 hover:text-primary hover:underline">
      <span aria-hidden className="inline-block rtl:-scale-x-100">←</span> {r.back}
    </Link>
  );

  if (state !== "ready" || !repo) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
        {back}
        {state === "loading" ? (
          <div className="mt-6 h-56 animate-pulse rounded-xl border border-line bg-surface" aria-busy="true" />
        ) : (
          <div className="mt-6 rounded-xl border border-dashed border-line bg-surface px-6 py-14 text-center">
            <p className="text-muted">{state === "missing" ? r.notFound : r.loadError}</p>
            <Link href="/repositories" className={buttonClass("outline", "md", "mt-5")}>
              {r.back}
            </Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-14">
      {back}

      <Card className="relative mt-6 overflow-hidden p-6 sm:p-8">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-accent" />
        {editing ? (
          <>
            <h1 className="font-display text-2xl">{r.edit}</h1>
            <div className="mt-5">
              <RepoForm
                initial={repo}
                submitLabel={r.save}
                pendingLabel={r.saving}
                onCancel={() => setEditing(false)}
                onSubmit={async (data) => {
                  setRepo(await updateRepository(repo.id, data));
                  setEditing(false);
                  setNotice(r.saved);
                }}
              />
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-tint text-primary-hover">
                  <RepoIcon className="size-6" />
                </span>
                <h1 className="min-w-0 break-words font-display text-[28px] leading-tight">{repo.name}</h1>
              </div>
              <StatusBadge status={repo.status} />
            </div>

            <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-primary/85">
              {repo.description || <span className="text-muted">{r.noDescription}</span>}
            </p>

            <dl className="mt-8 grid gap-4 border-t border-line-soft pt-6 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">{r.createdOn}</dt>
                <dd className="mt-0.5 font-medium">{formatDate(repo.created_at, locale)}</dd>
              </div>
              <div>
                <dt className="text-muted">{r.lastUpdated}</dt>
                <dd className="mt-0.5 font-medium">{formatDate(repo.updated_at, locale)}</dd>
              </div>
            </dl>

            {notice && (
              <p role="status" className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                {notice}
              </p>
            )}
            <div className="mt-4">
              <ErrorNote message={deleteError} />
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <Button
                variant="dark"
                onClick={() => {
                  setNotice(null);
                  setEditing(true);
                }}
              >
                {r.edit}
              </Button>
              <Button
                variant="outline"
                onClick={remove}
                disabled={deleting}
                className="text-red-700 hover:border-red-300 hover:bg-red-50"
              >
                {r.delete}
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
