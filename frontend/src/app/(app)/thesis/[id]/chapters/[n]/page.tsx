"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChapterEditor } from "@/components/thesis/ChapterEditor";
import { VersionList } from "@/components/thesis/VersionList";
import { ErrorNote } from "@/components/ui";
import { useLocale } from "@/lib/locale";
import { thesisWorkApi, type ChapterData } from "@/lib/thesis-api";
import { WORK_TEXT } from "@/lib/thesis-text";

/** /thesis/[id]/chapters/[n]: the chapter editor. */
export default function ChapterPage() {
  const { id, n } = useParams<{ id: string; n: string }>();
  const number = Number(n);
  const { locale } = useLocale();
  const tx = WORK_TEXT[locale];
  const [chapter, setChapter] = useState<ChapterData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      thesisWorkApi
        .chapter(id, number)
        .then(setChapter)
        .catch(() => setError(tx.errors.load)),
    [id, number, tx.errors.load],
  );

  useEffect(() => {
    let alive = true;
    thesisWorkApi
      .chapter(id, number)
      .then((c) => alive && setChapter(c))
      .catch(() => alive && setError(tx.errors.load));
    return () => {
      alive = false;
    };
  }, [id, number, tx.errors.load]);

  if (error) return <ErrorNote message={error} />;
  if (!chapter) return <div className="h-96 animate-pulse rounded-2xl bg-white/60" aria-busy="true" />;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/thesis/${id}`} className="text-sm font-medium text-muted hover:text-primary">
        ← {tx.editor.back}
      </Link>
      <div>
        <p className="text-sm font-medium text-accent">
          {tx.stages[`ch${chapter.number}`]}
          {chapter.read_only && <span className="ms-2 rounded-full bg-line-soft px-2 py-0.5 text-xs text-muted">{tx.editor.readOnly}</span>}
        </p>
        <h1 className="mt-1 font-display text-[28px] leading-tight">{chapter.title}</h1>
      </div>
      <ChapterEditor thesisId={id} chapter={chapter} tx={tx} editable={!chapter.read_only} onChange={setChapter} reload={reload} />
      <VersionList
        key={`${chapter.current?.number ?? 0}-${chapter.versions}`}
        thesisId={id}
        chapter={chapter}
        tx={tx}
        editable={!chapter.read_only}
        locale={locale}
        onChange={setChapter}
      />
    </div>
  );
}
