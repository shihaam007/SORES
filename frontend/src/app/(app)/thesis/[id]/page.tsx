"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DownloadIcon, FormIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { JobProgress } from "@/components/thesis/JobProgress";
import { Stepper } from "@/components/thesis/Stepper";
import { fieldClass } from "@/components/thesis/fields";
import { workError } from "@/components/thesis/work";
import { Button, buttonClass, Card, ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type ProposalStatus, type ThesisDecision, type ThesisDetail } from "@/lib/thesis-api";
import { WORK_TEXT, type WorkText } from "@/lib/thesis-text";

/** /thesis/[id]: stage stepper, chapters with their status, the running step, guideline and decisions. */
export default function ThesisWorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const router = useRouter();
  const [thesis, setThesis] = useState<ThesisDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    return thesisWorkApi
      .get(id)
      .then(setThesis)
      .catch(() => setError(tx.errors.load));
  }, [id, tx.errors.load]);

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .get(id)
      .then((t) => alive && setThesis(t))
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [id, tx.errors.load]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setActionError(workError(e, tx));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorNote message={error} />;
  if (!thesis) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  const editable = !thesis.read_only && thesis.status === "active";
  const failed = !thesis.job && thesis.last_job?.status === "failed" ? thesis.last_job : null;

  return (
    <div className="space-y-6">
      <Link href="/thesis" className="text-sm font-medium text-muted hover:text-primary">
        ← {tx.work.back}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-accent">
            {tx.work.stage}: {tx.stages[thesis.stage]}
          </p>
          <h1 className="mt-1 font-display text-[26px] leading-tight">{thesis.title}</h1>
          <p className="mt-1.5 text-sm text-muted">
            {[tx.levels[thesis.level], tx.languages[thesis.language], thesis.university, tx.styles[thesis.citation_style]].filter(Boolean).join(" · ")}
          </p>
        </div>
        {!thesis.read_only && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={busy || !!thesis.job} onClick={() => act(() => thesisWorkApi.update(id, { status: thesis.status === "active" ? "archived" : "active" }))}>
              {thesis.status === "active" ? tx.work.archive : tx.work.unarchive}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || !!thesis.job}
              aria-label={tx.work.delete}
              onClick={() => {
                if (!window.confirm(tx.work.confirmDelete)) return;
                setBusy(true);
                thesisWorkApi
                  .remove(id)
                  .then(() => router.push("/thesis"))
                  .catch((e) => {
                    setActionError(workError(e, tx));
                    setBusy(false);
                  });
              }}
            >
              <TrashIcon className="size-4" />
            </Button>
          </div>
        )}
      </div>

      {thesis.status !== "active" && !thesis.read_only && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{tx.work.archivedNote}</p>
      )}
      <ErrorNote message={actionError} />

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
        <Card className="h-fit p-3">
          <Stepper stage={thesis.stage} tx={tx} />
        </Card>

        <div className="space-y-4">
          {thesis.job && <JobProgress job={thesis.job} tx={tx} onDone={() => load()} />}
          {failed && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {tx.work.lastFailed} {failed.error} {tx.work.notCounted}
            </p>
          )}
          <Resume thesis={thesis} tx={tx} locale={locale} />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{tx.work.chapters}</h2>
          <ul className="space-y-3">
            {thesis.chapters.map((c) => {
              const canWrite = editable && !thesis.job && thesis.next_actions.includes(`write_chapter_${c.number}`) && !c.current_version;
              const tone =
                c.status === "approved" ? "bg-emerald-50 text-emerald-800" : c.status === "outdated" ? "bg-amber-50 text-amber-900" : c.status === "draft" ? "bg-highlight text-accent" : "bg-line-soft text-muted";
              return (
                <li key={c.number}>
                  <Card className="flex flex-wrap items-center gap-3 p-4">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-soft font-semibold text-primary">{c.number}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-primary">{c.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className={`rounded-full px-2 py-0.5 font-medium ${tone}`}>{tx.work.status[c.status]}</span>
                        {c.current_version && <span>{tx.work.version(c.current_version)}</span>}
                      </p>
                    </div>
                    {c.current_version ? (
                      <Link href={`/thesis/${id}/chapters/${c.number}`} className={buttonClass("outline", "sm")}>
                        {tx.work.open}
                      </Link>
                    ) : canWrite ? (
                      <Button size="sm" disabled={busy} onClick={() => act(() => thesisWorkApi.generate(id, c.number))}>
                        {tx.work.write(c.number)}
                      </Button>
                    ) : null}
                  </Card>
                </li>
              );
            })}
          </ul>
          <NextStep thesis={thesis} tx={tx} />
          <Proposal thesis={thesis} tx={tx} locale={locale} editable={editable} busy={busy || !!thesis.job} act={act} />
          <DataCard thesis={thesis} tx={tx} />
          <BookCard thesis={thesis} tx={tx} locale={locale} editable={editable} busy={busy || !!thesis.job} act={act} />
        </div>

        <div className="space-y-4">
          <Guideline thesis={thesis} tx={tx} editable={editable} onChange={setThesis} />
          <Decisions key={thesis.last_job?.id ?? "none"} id={id} tx={tx} editable={editable} />
        </div>
      </div>
    </div>
  );
}

/** "Continue where you left off": the one next thing to do, and chapters to approve again. */
function Resume({ thesis, tx, locale }: { thesis: ThesisDetail; tx: WorkText; locale: string }) {
  const t = tx.resume;
  const base = `/thesis/${thesis.id}`;
  const outdated = thesis.chapters.filter((c) => c.status === "outdated");
  const review = thesis.chapters.find((c) => c.current_version && c.status === "draft");
  const write = thesis.chapters.find((c) => !c.current_version && thesis.next_actions.includes(`write_chapter_${c.number}`));
  let next: { href: string; label: string } | null = null;
  if (review) next = { href: `${base}/chapters/${review.number}`, label: t.review(review.number) };
  else if (thesis.stage === "research") next = { href: `${base}/papers`, label: t.papers };
  else if (thesis.stage === "data" && !thesis.data.confirmed) next = { href: `${base}/data`, label: t.data };
  else if (write) next = { href: `${base}/chapters/${write.number}`, label: t.write(write.number) };
  else if (thesis.next_actions.includes("book") && !thesis.documents.some((d) => d.kind === "book")) next = { href: "#thesis-book", label: t.book };
  if (!thesis.job && !next && outdated.length === 0) return null;
  const date = new Date(thesis.updated_at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <Card className="space-y-3 border-accent/30 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-primary">{t.title}</h2>
        <p className="text-xs text-muted">{t.last(date)}</p>
      </div>
      {thesis.job ? (
        <p className="text-sm text-muted">{t.working}</p>
      ) : (
        next && (
          <Link href={next.href} className={buttonClass("primary", "sm")}>
            {next.label} →
          </Link>
        )
      )}
      {outdated.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <p>{t.outdated}</p>
          <ul className="mt-1.5 flex flex-wrap gap-2">
            {outdated.map((c) => (
              <li key={c.number}>
                <Link href={`${base}/chapters/${c.number}`} className="font-medium underline underline-offset-2">
                  {c.number}. {c.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function NextStep({ thesis, tx }: { thesis: ThesisDetail; tx: WorkText }) {
  const ch1 = thesis.chapters.find((c) => c.number === 1);
  const papersOpen = !!ch1?.approved_version;
  let text = "";
  if (thesis.stage === "ch1" && ch1?.current_version && !ch1.approved_version) text = tx.work.needs.approve_chapter_1;
  else if (thesis.stage === "research") text = thesis.papers.included >= thesis.papers.min ? tx.papers.ready : tx.work.researchSoon;
  if (!text && !papersOpen) return null;
  return (
    <Card className="space-y-3 p-4">
      {text && (
        <div>
          <p className="text-sm font-semibold text-primary">{tx.work.next}</p>
          <p className="mt-1 text-sm text-muted">{text}</p>
        </div>
      )}
      {papersOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{tx.work.papersCount(thesis.papers.included, thesis.papers.min)}</p>
          <Link href={`/thesis/${thesis.id}/papers`} className={buttonClass(thesis.stage === "research" ? "primary" : "outline", "sm")}>
            {tx.work.papersLink}
          </Link>
        </div>
      )}
    </Card>
  );
}

/** After Chapter 3: bring in the real data for Chapter 4 (the data page does the work). */
function DataCard({ thesis, tx }: { thesis: ThesisDetail; tx: WorkText }) {
  if (!thesis.chapters.find((c) => c.number === 3)?.approved_version) return null;
  const latest = thesis.data.latest;
  const ready = thesis.data.confirmed && latest;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-primary">{tx.data.card}</h2>
        <p className="mt-1 text-sm text-muted">{ready ? tx.data.cardReady(latest.rows) : tx.data.cardEmpty}</p>
      </div>
      <Link href={`/thesis/${thesis.id}/data`} className={buttonClass(ready ? "outline" : "primary", "sm")}>
        {thesis.data.datasets ? tx.data.cardOpen : tx.data.cardLink}
      </Link>
    </Card>
  );
}

function downloadName(title: string, kind: "proposal" | "book" = "proposal") {
  const words = title.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).slice(0, 8);
  return `${words.join("-") || "thesis"}-${kind === "book" ? "thesis" : "proposal"}.docx`;
}

/** After Chapter 4 is approved: what is still missing, then build, download and print the whole thesis. */
function BookCard({
  thesis,
  tx,
  locale,
  editable,
  busy,
  act,
}: {
  thesis: ThesisDetail;
  tx: WorkText;
  locale: string;
  editable: boolean;
  busy: boolean;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const t = tx.book;
  const [error, setError] = useState<string | null>(null);
  const ch4 = thesis.chapters.find((c) => c.number === 4);
  if (!ch4?.approved_version && !thesis.chapters.find((c) => c.number === 5)?.current_version) return null;
  const missing = thesis.chapters.filter((c) => c.status !== "approved");
  const doc = thesis.documents.find((d) => d.kind === "book");
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <Card id="thesis-book" className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold text-primary">{t.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.intro}</p>
      </div>
      {missing.length > 0 ? (
        <div className="rounded-lg bg-soft px-3 py-2.5">
          <p className="text-sm font-medium text-primary">{t.missing}</p>
          <ul className="mt-1.5 space-y-1 text-sm text-muted">
            {missing.map((c) => (
              <li key={c.number}>
                <Link href={`/thesis/${thesis.id}/chapters/${c.number}`} className="font-medium text-accent hover:underline">
                  {c.number}. {c.title}
                </Link>
                {c.status === "outdated" ? ` — ${t.outdated}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {doc && (
              <Button
                size="sm"
                onClick={() => {
                  setError(null);
                  thesisWorkApi.downloadDocument(thesis.id, doc, downloadName(thesis.title, "book")).catch((e) => setError(workError(e, tx)));
                }}
              >
                <DownloadIcon className="size-4" />
                {t.download}
              </Button>
            )}
            {editable && (
              <Button size="sm" variant={doc ? "outline" : "primary"} disabled={busy} onClick={() => act(() => thesisWorkApi.buildDocument(thesis.id, "book"))}>
                {doc ? t.rebuild : t.build}
              </Button>
            )}
            <Link href={`/thesis/${thesis.id}/print?kind=book`} target="_blank" className={buttonClass("ghost", "sm")}>
              {t.print}
            </Link>
          </div>
          {doc && <p className="text-xs text-muted">{t.built(date(doc.created_at))}</p>}
          {thesis.stage === "complete" && <p className="text-sm text-emerald-800">{t.complete}</p>}
        </>
      )}
      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
    </Card>
  );
}

/** The last step's failure, repeated next to the button that started it, so it is seen where the student clicked. */
function FailedHere({ thesis, tx, kind }: { thesis: ThesisDetail; tx: WorkText; kind: string }) {
  const job = thesis.last_job;
  if (thesis.job || !job || job.status !== "failed" || job.kind !== kind) return null;
  if (kind === "document" && job.target.kind && job.target.kind !== "proposal") return null;
  return (
    <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {tx.work.lastFailed} {job.error} {tx.work.notCounted}
    </p>
  );
}

/** Chapters 1-3 approved: export the proposal (Word / print), draft the questionnaire, record the university's decision. */
function Proposal({
  thesis,
  tx,
  locale,
  editable,
  busy,
  act,
}: {
  thesis: ThesisDetail;
  tx: WorkText;
  locale: string;
  editable: boolean;
  busy: boolean;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const t = tx.proposal;
  const ready = [1, 2, 3].every((n) => thesis.chapters.find((c) => c.number === n)?.approved_version);
  const [error, setError] = useState<string | null>(null);
  if (!ready) {
    if (!thesis.chapters.find((c) => c.number === 3)?.current_version) return null;
    return (
      <Card className="p-4">
        <h2 className="text-sm font-semibold text-primary">{t.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.locked}</p>
      </Card>
    );
  }
  const doc = thesis.documents.find((d) => d.kind === "proposal");
  const form = thesis.form;
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  return (
    <Card className="space-y-5 p-4">
      <div>
        <h2 className="text-sm font-semibold text-primary">{t.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.intro}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {doc && (
            <Button
              size="sm"
              onClick={() => {
                setError(null);
                thesisWorkApi.downloadDocument(thesis.id, doc, downloadName(thesis.title)).catch((e) => setError(workError(e, tx)));
              }}
            >
              <DownloadIcon className="size-4" />
              {t.download}
            </Button>
          )}
          {editable && (
            <Button size="sm" variant={doc ? "outline" : "primary"} disabled={busy} onClick={() => act(() => thesisWorkApi.buildDocument(thesis.id, "proposal"))}>
              {doc ? t.rebuild : t.build}
            </Button>
          )}
          <Link href={`/thesis/${thesis.id}/print?kind=proposal`} target="_blank" className={buttonClass("ghost", "sm")}>
            {t.print}
          </Link>
        </div>
        {doc && <p className="mt-2 text-xs text-muted">{t.built(date(doc.created_at))}</p>}
        {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
        <FailedHere thesis={thesis} tx={tx} kind="document" />
      </div>

      <div className="border-t border-line-soft pt-4">
        <h3 className="text-sm font-semibold text-primary">{t.questionnaire}</h3>
        <p className="mt-1 text-sm text-muted">{t.questionnaireHint}</p>
        {form && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-soft px-3 py-2.5">
            <FormIcon className="size-4 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-primary">{form.title}</p>
              <p className="text-xs text-muted">
                {t.formStatus[form.status] ?? form.status} · {t.responses(form.responses)}
              </p>
            </div>
            <Link href={`/forms/${form.id}`} className={buttonClass("outline", "sm")}>
              {t.questionnaireOpen}
            </Link>
          </div>
        )}
        {editable && (
          <Button size="sm" variant={form ? "ghost" : "secondary"} className="mt-3" disabled={busy} onClick={() => act(() => thesisWorkApi.questionnaire(thesis.id))}>
            {form ? t.questionnaireAgain : t.questionnaireMake}
          </Button>
        )}
        <FailedHere thesis={thesis} tx={tx} kind="questionnaire" />
      </div>

      <div className="border-t border-line-soft pt-4">
        <label htmlFor="proposal-status" className="text-sm font-semibold text-primary">
          {t.status}
        </label>
        <select
          id="proposal-status"
          value={thesis.proposal_status}
          disabled={!editable || busy}
          onChange={(e) => act(() => thesisWorkApi.update(thesis.id, { proposal_status: e.target.value as ProposalStatus }))}
          className={`${fieldClass} mt-2 py-2 text-sm`}
        >
          {Object.entries(t.statuses).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {thesis.proposal_status === "approved" && <p className="mt-2 text-sm text-emerald-800">{t.approvedNote}</p>}
      </div>
    </Card>
  );
}

function Guideline({ thesis, tx, editable, onChange }: { thesis: ThesisDetail; tx: WorkText; editable: boolean; onChange: (t: ThesisDetail) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function run(p: Promise<ThesisDetail>) {
    setBusy(true);
    setError(null);
    p.then(onChange)
      .catch((e) => setError(workError(e, tx)))
      .finally(() => setBusy(false));
  }

  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold text-primary">{tx.work.guideline}</h2>
      <p className="mt-1 text-xs text-muted">{thesis.has_guideline ? tx.work.guidelineLoaded(thesis.guideline_chars) : tx.work.guidelineHint}</p>
      {editable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept=".pdf,.docx"
            className="sr-only"
            aria-label={tx.work.guidelineUpload}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) run(thesisWorkApi.uploadGuideline(thesis.id, f));
            }}
          />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <UploadIcon className="size-4" />
            {thesis.has_guideline ? tx.work.guidelineReplace : tx.work.guidelineUpload}
          </Button>
          {thesis.has_guideline && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(thesisWorkApi.removeGuideline(thesis.id))}>
              {tx.work.guidelineRemove}
            </Button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </Card>
  );
}

function Decisions({ id, tx, editable }: { id: string; tx: WorkText; editable: boolean }) {
  const [items, setItems] = useState<ThesisDecision[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .decisions(id)
      .then((d) => alive && setItems(d))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [id]);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setError(null);
    thesisWorkApi
      .addDecision(id, text.trim())
      .then((d) => {
        setItems((all) => [...(all ?? []), d]);
        setText("");
      })
      .catch((err) => setError(workError(err, tx)));
  }

  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold text-primary">{tx.work.decisions}</h2>
      <p className="mt-1 text-xs text-muted">{tx.work.decisionsHint}</p>
      <ul className="mt-3 space-y-2">
        {items?.length === 0 && <li className="text-sm text-muted">{tx.work.decisionsEmpty}</li>}
        {items?.map((d) => (
          <li key={d.id} className="flex items-start gap-2 rounded-lg bg-soft px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 break-words">{noteText(d, tx)}</span>
            {editable && (
              <button
                type="button"
                className="shrink-0 text-muted hover:text-red-700"
                aria-label={tx.work.remove}
                onClick={() =>
                  thesisWorkApi
                    .removeDecision(id, d.id)
                    .then(() => setItems((all) => (all ?? []).filter((x) => x.id !== d.id)))
                    .catch((err) => setError(workError(err, tx)))
                }
              >
                <TrashIcon className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={tx.work.decisionPlaceholder} aria-label={tx.work.decisionPlaceholder} className={`${fieldClass} py-2 text-sm`} />
          <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()}>
            {tx.work.decisionAdd}
          </Button>
        </form>
      )}
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </Card>
  );
}

/** An agent note in the reader's language when its code is known; otherwise the stored text. */
function noteText(d: ThesisDecision, tx: WorkText) {
  const render = d.code ? tx.notes[d.code] : undefined;
  return render ? render(d.args ?? {}) : d.text;
}
