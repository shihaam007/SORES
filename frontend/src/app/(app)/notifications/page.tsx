"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, Notice, Pager, errorText, type Tone } from "@/components/admin/AdminKit";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, ErrorNote } from "@/components/ui";
import { PAGE_SIZE } from "@/lib/admin-api";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { useLocale } from "@/lib/locale";
import { INBOX_CHANGED, inboxApi, safeLink, type AppNotification, type NotificationKind } from "@/lib/notify-api";
import { RN_TEXT } from "@/lib/rn-text";

const KIND_TONE: Record<NotificationKind, Tone> = {
  announcement: "blue",
  research: "green",
  support: "amber",
  account: "gray",
  system: "gray",
};

export default function NotificationsPage() {
  const { locale } = useLocale();
  const n = RN_TEXT[locale].inbox;
  const c = ORG_TEXT[locale].common;
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AppNotification[] | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(() => {
    inboxApi
      .list({ unread: unreadOnly, page, page_size: PAGE_SIZE })
      .then((d) => {
        setRows(d.results);
        setCount(d.count);
        setError(null);
      })
      .catch((e) => setError(errorText(e, c.loadError)));
  }, [unreadOnly, page, c.loadError]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    window.addEventListener(INBOX_CHANGED, load);
    return () => {
      clearTimeout(id);
      window.removeEventListener(INBOX_CHANGED, load);
    };
  }, [load]);

  /** Tell the header bell; it and this page both reload. */
  const changed = (msg: string | null = null) => {
    setDone(msg);
    window.dispatchEvent(new Event(INBOX_CHANGED));
  };
  const fail = (e: unknown) => setError(errorText(e, c.loadError));

  const markRead = (x: AppNotification) => inboxApi.read(x.id).then(() => changed()).catch(fail);
  const remove = (x: AppNotification) =>
    inboxApi
      .remove(x.id)
      .then(() => {
        if (rows?.length === 1 && page > 1) setPage(page - 1);
        changed(n.done.removed);
      })
      .catch(fail);
  const markAll = () => inboxApi.readAll().then(() => changed(n.done.allRead)).catch(fail);

  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const hasUnread = rows?.some((x) => !x.is_read);

  return (
    <div className="mx-auto max-w-[900px] px-4 py-10 sm:px-8 sm:py-14">
      <PageHeader
        title={n.title}
        subtitle={n.subtitle}
        actions={
          (hasUnread || unreadOnly) && (
            <Button variant="outline" onClick={markAll}>
              {n.markAll}
            </Button>
          )
        }
      />

      <div role="tablist" aria-label={n.title} className="mt-8 inline-flex rounded-lg border border-line bg-white p-1">
        {([false, true] as const).map((u) => (
          <button
            key={String(u)}
            type="button"
            role="tab"
            aria-selected={unreadOnly === u}
            onClick={() => {
              setUnreadOnly(u);
              setPage(1);
            }}
            className={`rounded-md px-4 py-1.5 text-sm transition-colors ${
              unreadOnly === u ? "bg-ink font-medium text-white" : "text-muted hover:text-primary"
            }`}
          >
            {u ? n.views.unread : n.views.all}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <Notice message={done} />
        <ErrorNote message={error} />
      </div>

      <Card className="mt-4">
        <ul>
          {rows?.length === 0 && (
            <li className="px-5 py-12 text-center text-muted">{unreadOnly ? n.empty.unread : n.empty.all}</li>
          )}
          {rows?.map((x) => {
            const to = safeLink(x.link);
            return (
              <li key={x.id} className={`flex gap-4 border-b border-line-soft px-5 py-4 last:border-0 ${x.is_read ? "" : "bg-tint/40"}`}>
                <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${x.is_read ? "bg-line" : "bg-accent-strong"}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={KIND_TONE[x.kind] ?? "gray"}>{n.kinds[x.kind] ?? x.kind}</Badge>
                    <span className="text-xs text-muted">{time.format(new Date(x.created_at))}</span>
                    {!x.is_read && <span className="sr-only">{n.views.unread}</span>}
                  </div>
                  <p className={`mt-1.5 ${x.is_read ? "" : "font-semibold"}`}>{x.title}</p>
                  {x.body && <p className="mt-1 whitespace-pre-line text-sm text-muted">{x.body}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {to && (
                      <Link
                        href={to}
                        onClick={() => !x.is_read && markRead(x)}
                        className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-soft"
                      >
                        {n.open}
                      </Link>
                    )}
                    {!x.is_read && (
                      <Button variant="ghost" size="sm" onClick={() => markRead(x)}>
                        {n.markRead}
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => remove(x)}>
                      {n.remove}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Pager page={page} count={count} pageSize={PAGE_SIZE} onPage={setPage} labels={c} />
    </div>
  );
}
