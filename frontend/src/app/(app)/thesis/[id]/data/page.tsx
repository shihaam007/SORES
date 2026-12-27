"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { AnalysisTables } from "@/components/thesis/AnalysisTables";
import { DataMapper } from "@/components/thesis/DataMapper";
import { JobProgress } from "@/components/thesis/JobProgress";
import { workError } from "@/components/thesis/work";
import { Button, buttonClass, Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type ThesisAnalysis, type ThesisDataset, type ThesisDetail, type ThesisJob } from "@/lib/thesis-api";
import { WORK_TEXT } from "@/lib/thesis-text";

/** /thesis/[id]/data: bring in the real data, say what each column is, see the computed results. */
export default function ThesisDataPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const t = tx.data;
  const [thesis, setThesis] = useState<ThesisDetail | null>(null);
  const [datasets, setDatasets] = useState<ThesisDataset[]>([]);
  const [current, setCurrent] = useState<ThesisDataset | null>(null);
  const [analysis, setAnalysis] = useState<ThesisAnalysis | null>(null);
  const [job, setJob] = useState<ThesisJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const open = useCallback(
    (did: string) =>
      thesisWorkApi
        .dataset(id, did)
        .then(setCurrent)
        .catch((e) => setError(workError(e, tx))),
    [id, tx],
  );

  const load = useCallback(async () => {
    const [th, ds, an] = await Promise.all([thesisWorkApi.get(id), thesisWorkApi.datasets(id), thesisWorkApi.analysis(id)]);
    setThesis(th);
    setDatasets(ds);
    setAnalysis(an.analysis);
    setJob(th.job && th.job.kind === "analysis" ? th.job : null);
    return ds;
  }, [id]);

  useEffect(() => {
    let alive = true;
    Promise.all([thesisWorkApi.get(id), thesisWorkApi.datasets(id), thesisWorkApi.analysis(id)])
      .then(([th, ds, an]) => {
        if (!alive) return;
        setThesis(th);
        setDatasets(ds);
        setAnalysis(an.analysis);
        setJob(th.job && th.job.kind === "analysis" ? th.job : null);
        if (ds[0]) thesisWorkApi.dataset(id, ds[0].id).then((d) => alive && setCurrent(d)).catch(() => undefined);
      })
      .catch(() => alive && setLoadError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [id, tx.errors.load]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(workError(e, tx));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <ErrorNote message={loadError} />;
  if (!thesis) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const ch3 = thesis.chapters.find((c) => c.number === 3);
  const ch4 = thesis.chapters.find((c) => c.number === 4);
  const unlocked = !!ch3?.approved_version;
  const editable = !thesis.read_only && thesis.status === "active" && unlocked;
  const working = !!thesis.job;
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const skipped = analysis?.tests.filter((x) => x.skipped_reason).length ?? 0;
  const canWrite4 = editable && !working && thesis.next_actions.includes("write_chapter_4") && !ch4?.current_version;

  return (
    <div className="space-y-6">
      <Link href={`/thesis/${id}`} className="text-sm font-medium text-muted hover:text-primary">
        ← {t.back}
      </Link>
      <div>
        <h1 className="font-display text-[26px] leading-tight">{t.title}</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-muted">{t.intro}</p>
      </div>
      {!unlocked && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{t.locked}</p>}
      <ErrorNote message={error} />
      {job && (
        <JobProgress
          job={job}
          tx={tx}
          onDone={(j) => {
            setJob(null);
            if (j.status === "failed") setError(j.error);
            load().then((ds) => ds[0] && open(ds[0].id));
          }}
        />
      )}

      {editable && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-primary">{t.source}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-primary">
                <FormIcon className="size-4 text-accent" />
                {t.fromForm}
              </p>
              <p className="mt-1 text-xs text-muted">{thesis.form ? t.fromFormHint(thesis.form.title) : t.noForm}</p>
              {thesis.form && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  disabled={busy || working}
                  onClick={() =>
                    act(async () => {
                      const d = await thesisWorkApi.dataFromForm(id);
                      setCurrent(d);
                      await load();
                    })
                  }
                >
                  {t.fromForm}
                </Button>
              )}
            </div>
            <div className="rounded-lg border border-line p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-primary">
                <UploadIcon className="size-4 text-accent" />
                {t.upload}
              </p>
              <p className="mt-1 text-xs text-muted">{t.uploadHint}</p>
              <input
                ref={input}
                type="file"
                accept=".csv,.xlsx,text/csv"
                className="sr-only"
                aria-label={t.upload}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    act(async () => {
                      const d = await thesisWorkApi.uploadData(id, f);
                      setCurrent(d);
                      await load();
                    });
                }}
              />
              <Button size="sm" variant="outline" className="mt-3" disabled={busy || working} onClick={() => input.current?.click()}>
                {t.upload}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {current && (
        <Card className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-medium text-primary">{current.name || t.title}</h2>
              <p className="mt-0.5 text-sm text-muted">{t.summary(current.rows, current.columns)}</p>
            </div>
            {editable && !current.confirmed_at && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || working}
                aria-label={t.remove}
                onClick={() => {
                  if (!window.confirm(t.confirmRemove)) return;
                  act(async () => {
                    await thesisWorkApi.removeDataset(id, current.id);
                    setCurrent(null);
                    const ds = await load();
                    if (ds[0]) await open(ds[0].id);
                  });
                }}
              >
                <TrashIcon className="size-4" />
              </Button>
            )}
          </div>

          {current.problems.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-sm font-medium text-amber-900">{t.problems}</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm text-amber-900">
                {current.problems.map((p, i) => (
                  <li key={i}>{p.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold text-primary">{t.columns}</h3>
            <p className="mb-3 mt-1 max-w-3xl text-xs text-muted">{t.columnsHint}</p>
            <DataMapper
              key={current.id}
              dataset={current}
              tx={tx}
              editable={editable && !working}
              busy={busy}
              onConfirm={(columns) =>
                act(async () => {
                  const r = await thesisWorkApi.confirmMapping(id, current.id, columns);
                  setJob(r.job);
                })
              }
            />
          </div>

          {current.preview && current.preview.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">{t.preview}</summary>
              <div className="mt-2 overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-max border-collapse text-xs">
                  <thead className="bg-soft">
                    <tr>
                      {current.schema.map((c) => (
                        <th key={c.index} scope="col" className="px-2 py-1.5 text-start font-medium text-primary">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {current.preview.map((r, ri) => (
                      <tr key={ri} className="border-t border-line-soft">
                        {current.schema.map((c) => (
                          <td key={c.index} className="px-2 py-1 text-muted">
                            {r[c.index] ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </Card>
      )}

      {datasets.length > 1 && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-primary">{t.earlier}</h2>
          <ul className="mt-2 divide-y divide-line-soft">
            {datasets.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-primary">
                  {d.name || t.title} <span className="text-muted">· {t.summary(d.rows, d.columns)} · {date(d.created_at)}</span>
                </span>
                {current?.id !== d.id && (
                  <Button size="sm" variant="ghost" onClick={() => open(d.id)}>
                    {t.use}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {analysis && (
        <Card className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-primary">{t.results}</h2>
              <p className="mt-0.5 text-sm text-muted">
                {t.resultsHint} {t.computed(date(analysis.computed_at))}
              </p>
              {skipped > 0 && <p className="mt-1 text-sm text-amber-900">{t.notRun(skipped)}</p>}
            </div>
            {ch4?.current_version ? (
              <Link href={`/thesis/${id}/chapters/4`} className={buttonClass("outline", "sm")}>
                {t.openCh4}
              </Link>
            ) : canWrite4 ? (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await thesisWorkApi.generate(id, 4);
                    router.push(`/thesis/${id}/chapters/4`);
                  })
                }
              >
                {t.writeCh4}
              </Button>
            ) : null}
          </div>
          <AnalysisTables thesisId={id} tables={analysis.tables} figures={analysis.figures} tx={tx} />
        </Card>
      )}
    </div>
  );
}
