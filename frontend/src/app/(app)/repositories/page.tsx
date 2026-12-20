"use client";

import { useEffect, useState } from "react";
import { PlusIcon, RepoIcon, SearchIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Modal, RepoCard, RepoForm } from "@/components/repos/RepoParts";
import { Button, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import {
  REPO_STATUSES,
  createRepository,
  listRepositories,
  type RepoStatus,
  type Repository,
} from "@/lib/repositories";

export default function RepositoriesPage() {
  const { t } = useLocale();
  const r = t.repos;
  const [repos, setRepos] = useState<Repository[] | null>(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<RepoStatus | "">("");
  // "New repository" on the dashboard links here with ?new=1 to open the form straight away.
  const [creating, setCreating] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("new"),
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Search runs on the server; wait briefly so we don't send a request per keystroke.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      listRepositories({ search, status })
        .then((data) => {
          if (cancelled) return;
          setRepos(data);
          setError(false);
        })
        .catch(() => !cancelled && setError(true));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, status, reloadKey]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("new")) window.history.replaceState(null, "", "/repositories");
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const filtering = search.trim() !== "" || status !== "";

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={t.appNav.workspace}
        title={r.title}
        subtitle={r.subtitle}
        actions={
          <Button onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            {r.newRepo}
          </Button>
        }
      />

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">{r.searchPlaceholder}</span>
          <SearchIcon className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={r.searchPlaceholder}
            className="w-full rounded-lg border border-line bg-white py-2.5 pe-3.5 ps-10 text-[15px] outline-none transition placeholder:text-muted/70 focus:border-primary-hover focus:ring-2 focus:ring-highlight"
          />
        </label>
        <label className="sm:w-52">
          <span className="sr-only">{r.filterLabel}</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as RepoStatus | "")}
            className="w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none transition focus:border-primary-hover focus:ring-2 focus:ring-highlight"
          >
            <option value="">{r.allStatuses}</option>
            {REPO_STATUSES.map((s) => (
              <option key={s} value={s}>
                {r.status[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      <div className="mt-6">
        {error ? (
          <div className="space-y-3">
            <ErrorNote message={r.loadError} />
            <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              {t.chat.retry}
            </Button>
          </div>
        ) : repos === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label={t.common.loading}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl border border-line bg-surface" />
            ))}
          </div>
        ) : repos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface px-6 py-16 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-xl bg-tint text-primary-hover">
              <RepoIcon className="size-6" />
            </span>
            <h2 className="mt-5 font-display text-2xl">{filtering ? r.noMatches : r.empty}</h2>
            {filtering ? (
              <Button
                variant="outline"
                className="mt-6"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                }}
              >
                {r.clearFilters}
              </Button>
            ) : (
              <>
                <p className="mx-auto mt-2 max-w-md text-muted">{r.emptyHint}</p>
                <Button className="mt-6" onClick={() => setCreating(true)}>
                  <PlusIcon className="size-4" />
                  {r.newRepo}
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {repos.map((repo) => (
              <RepoCard key={repo.id} repo={repo} />
            ))}
          </div>
        )}
      </div>

      <Modal open={creating} title={r.newRepo} onClose={() => setCreating(false)}>
        <RepoForm
          submitLabel={r.create}
          pendingLabel={r.creating}
          onCancel={() => setCreating(false)}
          onSubmit={async (data) => {
            await createRepository(data);
            setCreating(false);
            setNotice(r.created);
            setReloadKey((k) => k + 1);
          }}
        />
      </Modal>
    </div>
  );
}
