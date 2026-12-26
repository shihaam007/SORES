"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { ArrowRightIcon, FileIcon, SearchIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { formatDate, libraryApi, type LibraryFacets, type LibraryItem, type LibrarySort } from "@/lib/library-api";
import { LIBRARY_TEXT } from "@/lib/library-text";

const selectClass =
  "rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-primary shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Research Library: everything a reviewer approved, readable by everyone (the full document needs sign-in). */
export default function LibraryPage() {
  // useSearchParams (/library?q=...) needs a Suspense boundary.
  return (
    <Suspense>
      <Library />
    </Suspense>
  );
}

function Library() {
  const { locale } = useLocale();
  const t = LIBRARY_TEXT[locale];
  const start = useSearchParams().get("q") ?? ""; // e.g. a keyword clicked on a study page
  const [query, setQuery] = useState(start);
  const [q, setQ] = useState(start.trim()); // debounced
  const [field, setField] = useState("");
  const [language, setLanguage] = useState("");
  const [sort, setSort] = useState<LibrarySort>("newest");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [count, setCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  // Which request the shown results / error belong to: loading = the current one has not answered yet.
  const [doneKey, setDoneKey] = useState("");
  const [errorKey, setErrorKey] = useState("");
  const [facets, setFacets] = useState<LibraryFacets | null>(null);

  const key = JSON.stringify([q, field, language, sort, page, attempt]);
  const loading = doneKey !== key && errorKey !== key;
  const error = errorKey === key;

  useEffect(() => {
    libraryApi.facets().then(setFacets).catch(() => setFacets(null));
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      const next = query.trim();
      setQ((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    libraryApi
      .list({ q, field, language, sort, page })
      .then((res) => {
        if (cancelled) return;
        setItems((prev) => (page === 1 ? res.results : [...prev, ...res.results]));
        setCount(res.count);
        setHasMore(Boolean(res.next));
        setDoneKey(key);
      })
      .catch(() => !cancelled && setErrorKey(key));
    return () => {
      cancelled = true;
    };
  }, [q, field, language, sort, page, key]);

  // A new filter starts again from page 1.
  const pickField = (v: string) => (setField(v), setPage(1));
  const pickLanguage = (v: string) => (setLanguage(v), setPage(1));
  const pickSort = (v: LibrarySort) => (setSort(v), setPage(1));

  const filtered = Boolean(q || field || language);

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        <header className="text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-primary-hover">{t.eyebrow}</p>
          <h1 className="mt-3 font-display text-[34px] leading-tight text-primary sm:text-[48px]">{t.title}</h1>
          <p className="mx-auto mt-3 max-w-2xl text-muted">{t.subtitle}</p>

          <label className="relative mx-auto mt-8 block max-w-2xl">
            <span className="sr-only">{t.searchLabel}</span>
            <SearchIcon className="pointer-events-none absolute start-5 top-1/2 size-5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.search}
              className="w-full rounded-full border border-line bg-white py-4 pe-5 ps-13 text-[15px] text-primary shadow-soft outline-none transition placeholder:text-muted/70 focus:border-primary-hover focus:ring-4 focus:ring-highlight/60"
            />
          </label>
        </header>

        <div className="mt-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
            {[{ value: "", count: facets?.total ?? 0 }, ...(facets?.fields ?? [])].map((f) => {
              const active = field === f.value;
              return (
                <button
                  key={f.value || "all"}
                  type="button"
                  onClick={() => pickField(f.value)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${
                    active ? "border-ink bg-ink text-white" : "border-line bg-white text-primary hover:bg-highlight/40"
                  }`}
                >
                  {f.value || t.allFields}
                  {facets && <span className={`ms-1.5 ${active ? "text-white/70" : "text-muted"}`}>{f.count}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex shrink-0 gap-2">
            <select aria-label={t.language} value={language} onChange={(e) => pickLanguage(e.target.value)} className={selectClass}>
              <option value="">{t.anyLanguage}</option>
              {(["en", "so", "ar"] as const).map((l) => (
                <option key={l} value={l}>
                  {t.languages[l]}
                </option>
              ))}
            </select>
            <select aria-label={t.sort} value={sort} onChange={(e) => pickSort(e.target.value as LibrarySort)} className={selectClass}>
              {(Object.keys(t.sorts) as LibrarySort[]).map((s) => (
                <option key={s} value={s}>
                  {t.sorts[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="mt-6 text-sm text-muted" aria-live="polite">
          {loading && page === 1 ? t.loading : !error && t.count(count)}
        </p>

        {error ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-8 text-center text-sm text-red-800">
            <p>{t.error}</p>
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className="mt-3 font-semibold underline">
              {t.retry}
            </button>
          </div>
        ) : !loading && items.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-line bg-white p-12 text-center text-muted">
            {filtered ? t.empty : t.emptyAll}
          </div>
        ) : (
          <ul className={`mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${loading && page === 1 ? "opacity-60" : ""}`}>
            {items.map((item) => (
              <li key={item.id}>
                <LibraryCard item={item} />
              </li>
            ))}
          </ul>
        )}

        {hasMore && !error && (
          <div className="mt-10 flex justify-center">
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={loading}
              className="rounded-full border border-line bg-white px-6 py-3 text-sm font-semibold text-primary shadow-soft transition hover:bg-highlight/40 disabled:opacity-60"
            >
              {loading ? t.loading : t.loadMore}
            </button>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function LibraryCard({ item }: { item: LibraryItem }) {
  const { locale } = useLocale();
  const t = LIBRARY_TEXT[locale];
  return (
    <Link
      href={`/library/${item.id}`}
      className="group flex h-full flex-col rounded-2xl border border-line bg-white p-6 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:border-primary-hover/40 hover:shadow-[0_12px_30px_#1a49e01f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
        {item.field && <span className="rounded-full bg-highlight/70 px-2.5 py-1 text-accent">{item.field}</span>}
        <span className="rounded-full bg-[#f1f3fb] px-2.5 py-1 text-muted">{t.languages[item.language] ?? item.language}</span>
        {item.file && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f3fb] px-2.5 py-1 text-muted">
            <FileIcon className="size-3.5" />
            {item.file.type === "pdf" ? t.pdf : t.file}
          </span>
        )}
      </div>
      <h2 className="mt-4 line-clamp-2 font-display text-lg leading-snug text-primary group-hover:text-primary-hover">{item.title}</h2>
      {item.authors.length > 0 && <p className="mt-2 line-clamp-1 text-sm font-medium text-primary">{item.authors.join(", ")}</p>}
      <p className="mt-0.5 line-clamp-1 text-sm text-muted">{item.institution || t.independent}</p>
      {item.abstract && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted">{item.abstract}</p>}
      <div className="mt-auto flex items-center justify-between pt-5 text-sm">
        <span className="text-muted">{formatDate(item.published_at, locale)}</span>
        <span className="inline-flex items-center gap-1 font-semibold text-primary-hover">
          {t.read}
          <ArrowRightIcon className="size-4 transition group-hover:translate-x-0.5 rtl:rotate-180" />
        </span>
      </div>
    </Link>
  );
}
