"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, LinkIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { shareUrl, type FormDetail } from "@/lib/forms-api";
import type { FormsText } from "@/lib/forms-text";
import { Dialog, fieldClass } from "./parts";

export function ShareDialog({ open, onClose, form, t }: { open: boolean; onClose: () => void; form: FormDetail; t: FormsText }) {
  const [copied, setCopied] = useState(false);
  const url = shareUrl(form.share_slug);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      (document.getElementById("share-url") as HTMLInputElement | null)?.select();
    }
  }

  const note =
    form.status === "draft" ? t.share.draft : !form.settings.public_link ? t.share.linkOff : form.status === "closed" ? t.share.closed : null;

  return (
    <Dialog open={open} onClose={onClose} title={t.share.title}>
      {note && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{note}</p>}
      <label htmlFor="share-url" className="mb-1.5 flex items-center gap-2 text-sm font-medium">
        <LinkIcon className="size-4 text-muted" />
        {t.share.link}
      </label>
      <div className="flex gap-2">
        <input id="share-url" readOnly dir="ltr" value={url} onFocus={(e) => e.target.select()} className={`${fieldClass} font-mono text-[13px]`} />
        <Button onClick={copy} size="sm" className="shrink-0">
          {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
          <span aria-live="polite">{copied ? t.share.copied : t.share.copy}</span>
        </Button>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg px-4 py-2 text-sm font-medium text-accent hover:bg-soft">
          {t.share.open}
        </a>
        <Button variant="outline" size="sm" onClick={onClose}>
          {t.common.close}
        </Button>
      </div>
    </Dialog>
  );
}
