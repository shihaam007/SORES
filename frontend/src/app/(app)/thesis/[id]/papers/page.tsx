"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { JobProgress } from "@/components/thesis/JobProgress";
import { PaperList } from "@/components/thesis/PaperList";
import { fieldClass } from "@/components/thesis/fields";
import { workError } from "@/components/thesis/work";
import { Button, buttonClass, Card, ErrorNote } from "@/components/ui";
import { fieldErrors } from "@/lib/api";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type ThesisPaper, type ThesisPapers } from "@/lib/thesis-api";
import { WORK_TEXT } from "@/lib/thesis-text";

/** /thesis/[id]/papers: run the research agent, keep or remove papers, add a paper by DOI. */
export default function PapersPage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const [data, setData] = useState<ThesisPapers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [doi, setDoi] = useState("");
  const [doiError, setDoiError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      thesisWorkApi
        .papers(id)
        .then(setData)
        .catch(() => setError(tx.errors.load)),
    [id, tx.errors.load],
  );

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .papers(id)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [id, tx.errors.load]);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const editable = !data.read_only;
  const working = !!data.job;
  const enough = data.included >= data.min;
  const failed = !working && data.last_job?.status === "failed" ? data.last_job : null;

  function search() {
    setBusy("search");
    setActionError(null);
    setNotice(null);
    thesisWorkApi
      .research(id, extra.trim())
      .then(() => reload())
      .catch((e) => setActionError(workError(e, tx)))
      .finally(() => setBusy(null));
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!doi.trim()) return;
    setBusy("doi");
    setDoiError(null);
    setNotice(null);
    thesisWorkApi
      .addPaper(id, doi.trim())
      .then(() => {
        setDoi("");
        setNotice(tx.papers.doiAdded);
        return reload();
      })
      .catch((err) => setDoiError(fieldErrors(err).doi ?? workError(err, tx)))
      .finally(() => setBusy(null));
  }

  function toggle(p: ThesisPaper) {
    setBusy(p.id);
    setActionError(null);
    thesisWorkApi
      .setIncluded(id, p.id, !p.included)
      .then(() => reload())
      .catch((e) => setActionError(workError(e, tx)))
      .finally(() => setBusy(null));
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={`/thesis/${id}`} className="text-sm font-medium text-muted hover:text-primary">
        ← {tx.papers.back}
      </Link>
      <div>
        <h1 className="font-display text-[28px] leading-tight">{tx.papers.title}</h1>
        <p className="mt-1.5 max-w-3xl text-muted">{tx.papers.subtitle}</p>
      </div>

      {!data.can_research ? (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{tx.papers.locked}</p>
      ) : (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-primary">{tx.papers.count(data.included, data.total)}</p>
            <p className={`text-sm ${enough ? "text-emerald-700" : "text-amber-800"}`}>{enough ? tx.papers.ready : tx.papers.needMore(data.min, data.included)}</p>
          </div>
          {working && data.job && <JobProgress job={data.job} tx={tx} onDone={() => void reload()} />}
          {failed && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {tx.work.lastFailed} {failed.error}
            </p>
          )}
          <ErrorNote message={actionError} />
          {editable && !working && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="extra" className="block text-sm font-medium text-primary">{tx.papers.extra}</label>
                <input id="extra" value={extra} maxLength={300} onChange={(e) => setExtra(e.target.value)} placeholder={tx.papers.extraPlaceholder} className={fieldClass} />
                <Button onClick={search} disabled={busy !== null}>
                  <SearchIcon className="size-4" />
                  {data.total ? tx.papers.runAgain : tx.papers.run}
                </Button>
              </div>
              <form onSubmit={add} className="space-y-2" noValidate>
                <label htmlFor="doi" className="block text-sm font-medium text-primary">{tx.papers.addDoi}</label>
                <input
                  id="doi"
                  value={doi}
                  maxLength={300}
                  onChange={(e) => setDoi(e.target.value)}
                  placeholder={tx.papers.doiPlaceholder}
                  aria-invalid={!!doiError || undefined}
                  aria-describedby={doiError ? "doi-error" : undefined}
                  className={fieldClass}
                />
                <Button type="submit" variant="outline" disabled={busy !== null || !doi.trim()}>
                  {busy === "doi" ? tx.papers.adding : tx.papers.add}
                </Button>
                {doiError && <p id="doi-error" className="text-xs text-red-700">{doiError}</p>}
              </form>
            </div>
          )}
          {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
          <p className="text-xs text-muted">{tx.papers.honest}</p>
          {enough && (
            <Link href={`/thesis/${id}/chapters/2`} className={buttonClass("primary", "sm")}>
              {tx.papers.openChapter2}
            </Link>
          )}
        </Card>
      )}

      {data.papers.length === 0 ? (
        data.can_research && !working && <p className="text-muted">{tx.papers.empty}</p>
      ) : (
        <PaperList papers={data.papers} tx={tx} editable={editable && !working} busy={busy} onToggle={toggle} />
      )}
    </div>
  );
}
