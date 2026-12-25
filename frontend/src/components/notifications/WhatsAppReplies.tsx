"use client";

import { useCallback, useEffect, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { Button, Card, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

/** Super Admin: replies people sent to the SORES WhatsApp number (stored from WAHA's webhook). */

interface Reply {
  id: string;
  phone: string;
  name: string;
  body: string;
  has_media: boolean;
  received_at: string;
  user: { id: string; full_name: string; email: string } | null;
}
interface Page {
  count: number;
  next: string | null;
  results: Reply[];
}

const TEXT: Record<Locale, Record<string, string>> = {
  en: { title: "Replies", search: "Search by number, name or text", empty: "No replies yet. Messages people send to the SORES WhatsApp number appear here.", media: "📎 Photo, voice note or file (open WhatsApp to see it)", more: "Show more", refresh: "Refresh", noAccount: "No SORES account" },
  so: { title: "Jawaabaha", search: "Ka raadi lambar, magac ama qoraal", empty: "Weli jawaab ma jirto. Fariimaha dadku u soo diraan lambarka WhatsApp ee SORES halkan ayay ka muuqanayaan.", media: "📎 Sawir, cod ama fayl (WhatsApp ka fur si aad u aragto)", more: "Tus kuwo kale", refresh: "Cusboonaysii", noAccount: "Akoon SORES ma laha" },
  ar: { title: "الردود", search: "ابحث بالرقم أو الاسم أو النص", empty: "لا توجد ردود بعد. الرسائل التي يرسلها الناس إلى رقم واتساب SORES تظهر هنا.", media: "📎 صورة أو رسالة صوتية أو ملف (افتح واتساب لرؤيتها)", more: "عرض المزيد", refresh: "تحديث", noAccount: "ليس لديه حساب SORES" },
};

export function WhatsAppReplies() {
  const { locale, t } = useLocale();
  const x = TEXT[locale];
  const [rows, setRows] = useState<Reply[] | null>(null);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(
    async (p: number) => {
      try {
        const q = new URLSearchParams({ page: String(p), ...(search.trim() ? { search: search.trim() } : {}) });
        const data = await api<Page>(`/admin/whatsapp/messages?${q}`);
        setRows((cur) => (p === 1 ? data.results : [...(cur ?? []), ...data.results]));
        setCount(data.count);
        setHasMore(!!data.next);
        setPage(p);
        setError(null);
      } catch (err) {
        if (rows === null) setHidden(true); // no permission: hide the card
        else setError(err instanceof Error ? err.message : t.common.error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rows` is only read to tell the first load apart
    [search, t.common.error],
  );

  useEffect(() => {
    const id = setTimeout(() => load(1), 250);
    return () => clearTimeout(id);
  }, [load]);

  // New replies show up on their own every 20 seconds (first page only, so "Show more" is not undone).
  useEffect(() => {
    if (page !== 1) return;
    const id = setInterval(() => load(1), 20000);
    return () => clearInterval(id);
  }, [page, load]);

  if (hidden) return null;
  const fmt = new Intl.DateTimeFormat(locale === "so" ? "en-GB" : locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">
          {x.title}
          {count > 0 && <span className="ms-2 text-base font-normal text-muted">({count})</span>}
        </h2>
        <Button variant="outline" size="sm" onClick={() => load(1)}>
          {x.refresh}
        </Button>
      </div>
      <label className="relative mt-4 block">
        <span className="sr-only">{x.search}</span>
        <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={x.search}
          className="w-full rounded-lg border border-line bg-white py-2 ps-9 pe-3 text-sm outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight"
        />
      </label>
      <div className="mt-3 empty:hidden">
        <ErrorNote message={error} />
      </div>
      {rows !== null && rows.length === 0 && <p className="mt-6 text-center text-sm text-muted">{x.empty}</p>}
      {rows !== null && rows.length > 0 && (
        <ul className="mt-4 divide-y divide-line">
          {rows.map((m) => (
            <li key={m.id} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 text-sm font-medium">
                  {m.name || m.user?.full_name || m.phone}{" "}
                  <span dir="ltr" className="font-normal text-muted">{m.phone}</span>
                </p>
                <time className="shrink-0 text-xs text-muted" dateTime={m.received_at}>
                  {fmt.format(new Date(m.received_at))}
                </time>
              </div>
              <p className="mt-0.5 text-xs text-muted">{m.user ? `${m.user.full_name} · ${m.user.email}` : x.noAccount}</p>
              {m.body && (
                <p className="mt-1.5 text-sm break-words whitespace-pre-wrap" dir="auto">
                  {m.body}
                </p>
              )}
              {m.has_media && <p className="mt-1.5 text-sm text-muted">{x.media}</p>}
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <div className="mt-3 text-center">
          <Button variant="ghost" size="sm" onClick={() => load(page + 1)}>
            {x.more}
          </Button>
        </div>
      )}
    </Card>
  );
}
