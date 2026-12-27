"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { thesisWorkApi, type ChapterData, type ChapterVersionItem } from "@/lib/thesis-api";
import type { WorkText } from "@/lib/thesis-text";
import { workError } from "./work";

/**
 * Every version of a chapter: open one to compare it side by side with the current draft, or restore it
 * as a new draft (nothing is deleted; the approved version stays). Mount it with key = current version,
 * so it starts closed and fresh after every change.
 */
export function VersionList({
  thesisId,
  chapter,
  tx,
  editable,
  locale,
  onChange,
}: {
  thesisId: string;
  chapter: ChapterData;
  tx: WorkText;
  editable: boolean;
  locale: string;
  onChange: (c: ChapterData) => void;
}) {
  const t = tx.versions;
  const [items, setItems] = useState<ChapterVersionItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [compare, setCompare] = useState<ChapterVersionItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = chapter.current;
  if (!current || chapter.versions < 2) return null;

  const date = (iso: string) =>
    new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    if (items) return;
    setError(null);
    try {
      setItems(await thesisWorkApi.versions(thesisId, chapter.number));
    } catch (e) {
      setError(workError(e, tx));
    }
  }

  async function act(fn: () => Promise<void>) {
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

  const openCompare = (v: ChapterVersionItem) =>
    act(async () => setCompare(await thesisWorkApi.version(thesisId, chapter.number, v.number)));

  const restore = (v: ChapterVersionItem) => {
    if (!window.confirm(t.restoreConfirm(v.number))) return;
    void act(async () => onChange(await thesisWorkApi.restoreVersion(thesisId, chapter.number, v.number)));
  };

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-primary">{t.title}</h2>
          <p className="mt-0.5 text-xs text-muted">{t.count(chapter.versions)}</p>
        </div>
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => void toggle()}>
          {open ? t.hide : t.show}
        </Button>
      </div>
      {error && (
        <p className="mt-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted">{t.hint}</p>
          {!items && !error && <div className="h-24 animate-pulse rounded-lg bg-soft" aria-busy="true" />}
          <ul className="divide-y divide-line-soft rounded-lg border border-line-soft">
            {items?.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-primary">
                    {t.version(v.number)}
                    {v.is_current && <span className="rounded-full bg-highlight px-2 py-0.5 text-xs font-medium text-accent">{t.current}</span>}
                    {v.is_approved && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">{t.approved}</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {tx.editor.origin[v.origin] ?? v.origin} · {date(v.created_at)}
                    {typeof v.words === "number" ? ` · ${t.words(v.words)}` : ""}
                  </p>
                  {v.instruction && <p className="mt-0.5 line-clamp-2 text-xs text-muted">“{v.instruction}”</p>}
                </div>
                {!v.is_current && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void openCompare(v)}>
                      {t.compare}
                    </Button>
                    {editable && !chapter.job && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => restore(v)}>
                        {t.restore}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {compare && <Compare left={compare} chapter={chapter} tx={tx} onClose={() => setCompare(null)} />}
        </div>
      )}
    </Card>
  );
}

function Compare({ left, chapter, tx, onClose }: { left: ChapterVersionItem; chapter: ChapterData; tx: WorkText; onClose: () => void }) {
  const t = tx.versions;
  const right = chapter.current!;
  const titles = Object.fromEntries(chapter.outline.map((s) => [s.key, s.title]));
  const a = Object.fromEntries((left.sections ?? []).map((s) => [s.key, s]));
  const b = Object.fromEntries((right.sections ?? []).map((s) => [s.key, s]));
  const keys = [...new Set([...(right.sections ?? []).map((s) => s.key), ...(left.sections ?? []).map((s) => s.key)])];
  const pane = (text: string | undefined) =>
    text === undefined ? (
      <p className="text-xs italic text-muted">{t.missing}</p>
    ) : (
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-primary">{text}</p>
    );

  return (
    <section aria-label={t.comparing(left.number, right.number)} className="space-y-3 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-primary">{t.comparing(left.number, right.number)}</p>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t.closeCompare}
        </Button>
      </div>
      {keys.map((key) => {
        const old = a[key]?.body_markdown;
        const now = b[key]?.body_markdown;
        const same = (old ?? "").trim() === (now ?? "").trim();
        return (
          <div key={key} className="space-y-2 border-t border-line-soft pt-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary">
              {titles[key] ?? a[key]?.title ?? b[key]?.title ?? key}
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${same ? "bg-line-soft text-muted" : "bg-amber-50 text-amber-900"}`}>
                {same ? t.same : t.changed}
              </span>
            </p>
            {!same && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-md bg-soft p-2.5">
                  <p className="mb-1 text-xs font-medium text-muted">{t.version(left.number)}</p>
                  {pane(old)}
                </div>
                <div className="rounded-md bg-highlight/40 p-2.5">
                  <p className="mb-1 text-xs font-medium text-muted">{t.version(right.number)}</p>
                  {pane(now)}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
