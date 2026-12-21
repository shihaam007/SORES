"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";
import { INBOX_CHANGED, inboxApi, safeLink, type AppNotification } from "@/lib/notify-api";
import { RN_TEXT } from "@/lib/rn-text";

const POLL_MS = 60_000;

/** Header bell: unread count, refreshed on a timer, on window focus and after inbox changes. */
export function NotificationBell() {
  const { locale } = useLocale();
  const n = RN_TEXT[locale].inbox;
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => {
    inboxApi
      .unreadCount()
      .then((d) => setUnread(d.unread))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), POLL_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener(INBOX_CHANGED, refresh);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(INBOX_CHANGED, refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {
      inboxApi
        .list({ page: 1, page_size: 6 })
        .then((d) => setItems(d.results))
        .catch(() => setItems([]));
    }, 0);
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const changed = () => window.dispatchEvent(new Event(INBOX_CHANGED));

  const openItem = (x: AppNotification) => {
    setOpen(false);
    if (!x.is_read) inboxApi.read(x.id).then(changed).catch(() => {});
    const to = safeLink(x.link);
    router.push(to ?? "/notifications");
  };

  const markAll = () => {
    inboxApi
      .readAll()
      .then(() => {
        setItems((xs) => xs?.map((x) => ({ ...x, is_read: true })) ?? null);
        changed();
      })
      .catch(() => {});
  };

  const label = unread > 0 ? `${n.bell} — ${n.unread(unread)}` : n.bell;
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={label}
        title={label}
        className="relative grid size-10 place-items-center rounded-lg border border-line bg-white transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-hover"
      >
        <BellIcon />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary-hover px-1 text-[11px] font-semibold leading-none text-white tabular-nums"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 top-12 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-white shadow-lift">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <p className="font-medium">{n.title}</p>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="text-xs font-medium text-primary-hover hover:underline">
                {n.markAll}
              </button>
            )}
          </div>
          <ul className="max-h-[22rem] overflow-y-auto">
            {items === null && <li className="px-4 py-6 text-center text-sm text-muted">…</li>}
            {items?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">{n.empty.all}</li>}
            {items?.map((x) => (
              <li key={x.id} className="border-b border-line-soft last:border-0">
                <button type="button" onClick={() => openItem(x)} className="flex w-full gap-3 px-4 py-3 text-start hover:bg-soft">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${x.is_read ? "bg-transparent" : "bg-accent-strong"}`}
                  />
                  <span className="min-w-0">
                    <span className={`block truncate text-sm ${x.is_read ? "" : "font-semibold"}`}>
                      {!x.is_read && <span className="sr-only">{n.views.unread}: </span>}
                      {x.title}
                    </span>
                    {x.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{x.body}</span>}
                    <span className="mt-1 block text-[11px] text-muted">{time.format(new Date(x.created_at))}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-line px-4 py-3 text-center text-sm font-medium text-primary-hover hover:bg-soft hover:text-primary"
          >
            {n.seeAll}
          </Link>
        </div>
      )}
    </div>
  );
}
