"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { ArrowRightIcon, CopyIcon, DownloadIcon, FileIcon, LinkIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";
import { ApiError, downloadFile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RETURN_TO } from "@/lib/chat";
import { useLocale } from "@/lib/locale";
import { formatDate, libraryApi, type LibraryItem } from "@/lib/library-api";
import { LIBRARY_TEXT } from "@/lib/library-text";

/** One study of the Research Library: details for everyone; the document itself for signed-in readers. */
export default function LibraryItemPage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useLocale();
  const t = LIBRARY_TEXT[locale];
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    libraryApi
      .get(id)
      .then((res) => {
        if (cancelled) return;
        setItem(res);
        setState("ready");
        document.title = `${res.title} · SORES`;
      })
      .catch((err) => !cancelled && setState(err instanceof ApiError && err.status === 404 ? "missing" : "error"));
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen">
      <LandingNav />
      <main className="mx-auto max-w-[1200px] px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
        <Link href="/library" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-hover hover:underline">
          <ArrowRightIcon className="size-4 rotate-180 rtl:rotate-0" />
          {t.back}
        </Link>

        {state === "loading" && <p className="py-24 text-center text-muted">{t.loading}</p>}
        {(state === "missing" || state === "error") && (
          <div className="mt-8 rounded-2xl border border-dashed border-line bg-white p-12 text-center text-muted">
            {state === "missing" ? t.notFound : t.error}
          </div>
        )}

        {state === "ready" && item && (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <article className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                {item.field && <span className="rounded-full bg-highlight/70 px-2.5 py-1 text-accent">{item.field}</span>}
                <span className="rounded-full bg-[#f1f3fb] px-2.5 py-1 text-muted">{t.languages[item.language] ?? item.language}</span>
              </div>
              <h1 className="mt-4 font-display text-[28px] leading-tight text-primary sm:text-[40px]">{item.title}</h1>
              {item.authors.length > 0 && <p className="mt-4 text-base font-medium text-primary">{item.authors.join(", ")}</p>}
              <p className="mt-1 text-sm text-muted">
                {item.institution || t.independent}
                {item.published_at && ` · ${t.published} ${formatDate(item.published_at, locale)}`}
              </p>

              {item.abstract && (
                <section className="mt-8 rounded-2xl border border-line bg-white p-6 shadow-soft sm:p-8">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-primary-hover">{t.abstract}</h2>
                  <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-primary">{item.abstract}</p>
                </section>
              )}

              {item.keywords.length > 0 && (
                <section className="mt-6">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{t.keywords}</h2>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {item.keywords.map((k) => (
                      <li key={k}>
                        <Link
                          href={`/library?q=${encodeURIComponent(k)}`}
                          className="inline-block rounded-full border border-line bg-white px-3 py-1 text-sm text-primary hover:bg-highlight/40"
                        >
                          {k}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="mt-10">
                <h2 className="font-display text-xl text-primary">{t.fullText}</h2>
                <div className="mt-4">
                  <FullText item={item} />
                </div>
              </section>
            </article>

            <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-2xl border border-line bg-white p-6 shadow-soft">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{t.details}</h2>
                <dl className="mt-4 space-y-4 text-sm">
                  {item.authors.length > 0 && <Detail label={t.authors} value={item.authors.join(", ")} />}
                  <Detail label={t.institution} value={item.institution || t.independent} />
                  {item.field && <Detail label={t.field} value={item.field} />}
                  <Detail label={t.language} value={t.languages[item.language] ?? item.language} />
                  {item.published_at && <Detail label={t.published} value={formatDate(item.published_at, locale)} />}
                </dl>
              </div>
              <button
                type="button"
                onClick={copyLink}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-semibold text-primary shadow-soft transition hover:bg-highlight/40"
              >
                {copied ? <CopyIcon className="size-4" /> : <LinkIcon className="size-4" />}
                {copied ? t.copied : t.copyLink}
              </button>
            </aside>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium text-primary">{value}</dd>
    </div>
  );
}

/** The document: a PDF reader for signed-in people, a download for other files, a sign-in card otherwise. */
function FullText({ item }: { item: LibraryItem }) {
  const { user, loading } = useAuth();
  const { locale } = useLocale();
  const t = LIBRARY_TEXT[locale];
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const isPdf = item.file?.type === "pdf";

  useEffect(() => {
    if (!user || !isPdf) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    libraryApi
      .file(item.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [user, isPdf, item.id]);

  const download = () => downloadFile(libraryApi.downloadPath(item.id), item.file?.name || "research").catch(() => setFailed(true));

  if (!item.file) {
    return <div className="rounded-2xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">{t.noFile}</div>;
  }

  if (loading) return <p className="text-sm text-muted">{t.loadingFile}</p>;

  if (!user) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-line bg-white p-8 text-center shadow-soft sm:p-12">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#376aff] to-[#1039cf]" />
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-highlight/60 text-accent">
          <FileIcon className="size-7" />
        </span>
        <h3 className="mt-5 font-display text-xl text-primary">{t.signInTitle}</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">{t.signInBody}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/register"
            onClick={() => sessionStorage.setItem(RETURN_TO, `/library/${item.id}`)}
            className={buttonClass("primary", "md", "rounded-full!")}
          >
            {t.signUp}
          </Link>
          <Link
            href="/login"
            onClick={() => sessionStorage.setItem(RETURN_TO, `/library/${item.id}`)}
            className={buttonClass("outline", "md", "rounded-full!")}
          >
            {t.signIn}
          </Link>
        </div>
      </div>
    );
  }

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#f7f8fd] px-4 py-3">
      <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-primary">
        <FileIcon className="size-4 shrink-0 text-accent" />
        <span className="truncate">{item.file.name}</span>
      </span>
      <div className="flex gap-2">
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("outline", "sm", "rounded-full!")}>
            {t.openTab}
          </a>
        )}
        <button type="button" onClick={download} className={buttonClass("primary", "sm", "rounded-full!")}>
          <DownloadIcon className="size-4" />
          {t.download}
        </button>
      </div>
    </div>
  );

  if (!isPdf || failed) {
    return (
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
        {toolbar}
        <p className="p-8 text-center text-sm text-muted">{failed ? t.fileError : t.notPdf(item.file.type || "file")}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
      {toolbar}
      {url ? (
        <iframe src={url} title={item.title} className="h-[80vh] min-h-[520px] w-full bg-[#f1f3fb]" />
      ) : (
        <p className="py-24 text-center text-sm text-muted">{t.loadingFile}</p>
      )}
    </div>
  );
}
