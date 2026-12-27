"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons";
import { Button, Card, ErrorNote } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { thesisWorkApi, type ChapterData } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";
import { fieldClass } from "./fields";
import { JobProgress } from "./JobProgress";
import { AnalysisTables } from "./AnalysisTables";
import { SectionCard } from "./SectionCard";
import { workError } from "./work";

/**
 * A chapter's current draft, section by section: edit, regenerate one section, rewrite the chapter,
 * approve. Every change is a new version on the server; a stale edit (changed elsewhere) is refused.
 */
export function ChapterEditor({
  thesisId,
  chapter,
  tx,
  editable,
  onChange,
  reload,
}: {
  thesisId: string;
  chapter: ChapterData;
  tx: WorkText;
  editable: boolean;
  onChange: (c: ChapterData) => void;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [instruction, setInstruction] = useState("");
  const current = chapter.current;
  const working = !!chapter.job;
  const canEdit = editable && !working;
  const titles = Object.fromEntries(chapter.outline.map((s) => [s.key, s.title]));

  async function run<T>(fn: () => Promise<T>, after?: (r: T) => void): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      after?.(r);
      return true;
    } catch (e) {
      if (e instanceof ApiError && (e.data as { code?: string } | null)?.code === "stale_version") setStale(true);
      setError(workError(e, tx));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const startJob = (fn: () => Promise<unknown>) => run(fn, () => void reload());

  const cite = (n: number) => {
    const p = chapter.cited[String(n)];
    if (!p) return <span className="text-muted">[{n}]</span>;
    const label = `${tx.refs.cite(n)}: ${p.title}${p.year ? ` (${p.year})` : ""}`;
    return (
      <a
        href={p.doi ? `https://doi.org/${p.doi}` : p.url}
        target="_blank"
        rel="noopener noreferrer"
        title={label}
        aria-label={label}
        className="rounded px-0.5 font-medium text-accent hover:bg-highlight"
      >
        [{n}]
      </a>
    );
  };

  const failed = !working && chapter.last_job?.status === "failed" ? chapter.last_job : null;
  const isApproved = current && chapter.approved_version === current.number;

  return (
    <div className="space-y-5">
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
        <strong className="font-semibold">{tx.editor.aiNotice}</strong> {tx.editor.markers}
      </p>
      {chapter.job && <JobProgress job={chapter.job} tx={tx} titles={titles} onDone={() => void reload()} />}
      {failed && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          {tx.work.lastFailed} {failed.error}
        </p>
      )}
      <ErrorNote message={error} />
      {stale && (
        <Button variant="outline" size="sm" onClick={() => reload().then(() => (setStale(false), setError(null)))}>
          {tx.editor.reload}
        </Button>
      )}

      {current && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="text-sm">
            <p className="font-medium text-primary">
              {tx.editor.current(current.number)} · <span className="text-muted">{tx.editor.origin[current.origin]}</span>
            </p>
            {chapter.approved_version && <p className="mt-0.5 text-muted">{tx.editor.approvedVersion(chapter.approved_version)}</p>}
          </div>
          {isApproved ? (
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
              <CheckIcon className="size-4" />
              {tx.editor.approved}
            </p>
          ) : (
            canEdit && (
              <div className="max-w-md text-end">
                <Button disabled={busy} onClick={() => run(() => thesisWorkApi.approve(thesisId, chapter.number, current.number), (r) => onChange(r.chapter))}>
                  <CheckIcon className="size-4" />
                  {tx.editor.approve(current.number)}
                </Button>
                <p className="mt-1.5 text-xs text-muted">{tx.editor.approveHint}</p>
              </div>
            )
          )}
        </Card>
      )}

      {!current && !working && <p className="text-muted">{tx.editor.noDraft}</p>}

      {current?.sections?.map((s) => (
        <SectionCard
          key={`${current.number}-${s.key}`}
          section={s}
          tx={tx}
          editable={canEdit}
          busy={busy}
          onSave={(body) => run(() => thesisWorkApi.saveChapter(thesisId, chapter.number, current.number, [{ key: s.key, body_markdown: body }]), onChange)}
          onRegenerate={(instr) => startJob(() => thesisWorkApi.regenerateSection(thesisId, chapter.number, s.key, instr))}
          cite={cite}
          extra={
            chapter.analysis && ((s.tables?.length ?? 0) > 0 || (s.figures?.length ?? 0) > 0) ? (
              <AnalysisTables
                thesisId={thesisId}
                tables={(s.tables ?? []).map((tid) => chapter.analysis!.tables[tid]).filter(Boolean)}
                figures={(s.figures ?? []).map((fid) => chapter.analysis!.figures[fid]).filter(Boolean)}
                tx={tx}
              />
            ) : undefined
          }
        />
      ))}

      {current && (chapter.references.length > 0 || chapter.number > 1) && (
        <Card className="p-5 sm:p-6">
          <h2 className="font-display text-lg text-primary">{tx.refs.title}</h2>
          {chapter.references.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{tx.refs.none}</p>
          ) : (
            <ol className="mt-3 space-y-2 text-sm leading-relaxed text-primary">
              {chapter.references.map((r) => (
                <li key={r.number} className="break-words ps-6 -indent-6">
                  {r.text}
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      {canEdit && chapter.can_write.ok && (
        <Card className="space-y-3 p-4">
          <label htmlFor="chapter-instruction" className="block text-sm font-medium text-primary">
            {tx.editor.chapterInstruction}
          </label>
          <textarea id="chapter-instruction" rows={2} maxLength={2000} value={instruction} onChange={(e) => setInstruction(e.target.value)} className={`${fieldClass} resize-y`} />
          <Button variant="outline" disabled={busy} onClick={() => startJob(() => thesisWorkApi.generate(thesisId, chapter.number, instruction.trim())).then((ok) => ok && setInstruction(""))}>
            {current ? tx.editor.rewriteChapter : tx.work.write(chapter.number)}
          </Button>
        </Card>
      )}
    </div>
  );
}
