"use client";

import { useState } from "react";
import { dropQueued, syncQueue, useOnline, useQueue } from "@/lib/forms-offline";
import type { FormsText } from "@/lib/forms-text";

/**
 * Online / offline badge with the number of responses waiting on this device, a "Sync now"
 * button, and the responses the server refused (kept until sent again or removed).
 */
export function OfflineStatus({ slug, t, onSynced }: { slug: string; t: FormsText; onSynced?: (sent: number) => void }) {
  const o = t.offline;
  const online = useOnline();
  const queue = useQueue(slug);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const failed = queue.filter((q) => q.error);

  async function sync() {
    setBusy(true);
    setNote(null);
    const r = await syncQueue(slug);
    setBusy(false);
    if (r.sent) onSynced?.(r.sent);
    setNote(r.failed ? o.syncPartial(r.sent, r.failed) : r.sent ? o.synced(r.sent) : null);
  }

  if (online && !queue.length && !note) return null;

  return (
    <div role="status" className="rounded-lg border border-line bg-white px-4 py-3 text-sm shadow-soft">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            online ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
          }`}
        >
          <span aria-hidden className={`size-2 rounded-full ${online ? "bg-emerald-500" : "bg-amber-500"}`} />
          {online ? o.online : o.offline}
        </span>
        {queue.length > 0 && <span className="text-muted">{o.pending(queue.length)}</span>}
        {queue.length > 0 && (
          <button
            type="button"
            onClick={sync}
            disabled={!online || busy}
            className="ms-auto rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? o.syncing : o.syncNow}
          </button>
        )}
      </div>
      {!online && <p className="mt-1.5 text-xs text-muted">{o.offlineHint}</p>}
      {note && <p className="mt-1.5 text-xs text-muted">{note}</p>}
      {failed.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-t border-line pt-2">
          {failed.map((q) => (
            <li key={q.client_id} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-red-700">
                {o.refused(new Date(q.captured_at).toLocaleString())}: {q.error}
              </span>
              <button
                type="button"
                onClick={() => window.confirm(o.removeConfirm) && dropQueued(slug, q.client_id)}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                {o.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
