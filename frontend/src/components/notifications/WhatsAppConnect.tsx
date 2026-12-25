"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

/**
 * Super Admin: link the WhatsApp number that sends SORES notices (WAHA). Start -> scan the QR code with
 * WhatsApp on the phone (Linked devices) -> connected. The API URL and key never reach the browser.
 */

type Status = "MISSING" | "STOPPED" | "STARTING" | "SCAN_QR_CODE" | "WORKING" | "FAILED";
interface Session {
  configured: boolean;
  provider: "waha" | "meta" | null;
  status: Status | null;
  me: { id: string; pushName: string } | null;
  qr: string | null;
}

const TEXT: Record<Locale, Record<string, string>> = {
  en: {
    title: "Connect a WhatsApp number",
    start: "Start",
    starting: "Starting…",
    scan: "On the phone: WhatsApp → Settings → Linked devices → Link a device, then scan this code.",
    waiting: "Waiting for the QR code…",
    connected: "Connected",
    logout: "Disconnect",
    failed: "The connection failed. Press Start to try again.",
    stopped: "Not connected. Press Start to show a QR code.",
    notConfigured: "The WhatsApp service is not set up on the server yet (WHATSAPP_API_URL, WHATSAPP_API_TOKEN).",
    meta: "This server uses the official WhatsApp Cloud API: no QR code is needed.",
    note: "Use a separate number for SORES: messages sent this way go through WhatsApp Web.",
  },
  so: {
    title: "Ku xir lambar WhatsApp",
    start: "Bilow",
    starting: "Waa la bilaabayaa…",
    scan: "Taleefanka: WhatsApp → Settings → Linked devices → Link a device, kadibna scan garee koodhkan.",
    waiting: "Waxaa la sugayaa QR code-ka…",
    connected: "Waa ku xiran yahay",
    logout: "Ka goo",
    failed: "Xiriirku wuu fashilmay. Riix Bilow si aad mar kale isku daydo.",
    stopped: "Ma xirna. Riix Bilow si QR code u soo baxo.",
    notConfigured: "Adeegga WhatsApp weli serverka laguma dejin (WHATSAPP_API_URL, WHATSAPP_API_TOKEN).",
    meta: "Serverkani wuxuu isticmaalaa WhatsApp Cloud API rasmiga ah: QR code looma baahna.",
    note: "SORES u isticmaal lambar gaar ah: fariimahan waxay maraan WhatsApp Web.",
  },
  ar: {
    title: "ربط رقم واتساب",
    start: "ابدأ",
    starting: "جارٍ البدء…",
    scan: "على الهاتف: واتساب ← الإعدادات ← الأجهزة المرتبطة ← ربط جهاز، ثم امسح هذا الرمز.",
    waiting: "بانتظار رمز QR…",
    connected: "متصل",
    logout: "قطع الاتصال",
    failed: "فشل الاتصال. اضغط ابدأ للمحاولة مجدداً.",
    stopped: "غير متصل. اضغط ابدأ لإظهار رمز QR.",
    notConfigured: "خدمة واتساب غير مُعدّة على الخادم بعد (WHATSAPP_API_URL، WHATSAPP_API_TOKEN).",
    meta: "هذا الخادم يستخدم WhatsApp Cloud API الرسمية: لا حاجة لرمز QR.",
    note: "استخدم رقماً خاصاً لـ SORES: الرسائل تُرسل عبر واتساب ويب.",
  },
};

export function WhatsAppConnect() {
  const { locale, t } = useLocale();
  const x = TEXT[locale];
  const [s, setS] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setS(await api<Session>("/admin/whatsapp/session"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }, [t.common.error]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  // While waiting for a scan, keep the QR code fresh (WhatsApp changes it every ~20 s) and notice the link.
  const waiting = s?.status === "SCAN_QR_CODE" || s?.status === "STARTING";
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [waiting, load]);

  async function act(action: "start" | "logout") {
    setBusy(true);
    setError(null);
    try {
      setS(await api<Session>("/admin/whatsapp/session", { method: "POST", body: JSON.stringify({ action }) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setBusy(false);
    }
  }

  if (!s && !error) return null;
  const phone = s?.me?.id ? "+" + s.me.id.split("@")[0] : "";

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <h2 className="font-display text-xl">{x.title}</h2>
      <div className="mt-4 space-y-4">
        {s && !s.configured && <p className="text-sm text-muted">{x.notConfigured}</p>}
        {s?.provider === "meta" && <p className="text-sm text-muted">{x.meta}</p>}

        {s?.provider === "waha" && s.status === "WORKING" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-800">
              <span aria-hidden className="size-2 rounded-full bg-emerald-500" />
              {x.connected}
              {phone && <span dir="ltr" className="font-normal text-muted">{phone}{s.me?.pushName ? ` · ${s.me.pushName}` : ""}</span>}
            </p>
            <Button variant="outline" size="sm" onClick={() => act("logout")} disabled={busy}>
              {x.logout}
            </Button>
          </div>
        )}

        {s?.provider === "waha" && waiting && (
          <div className="flex flex-col items-center gap-3 text-center">
            {s.qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data: URL from our own API, changes every few seconds
              <img src={s.qr} alt="WhatsApp QR code" className="size-64 max-w-full rounded-lg border border-line bg-white p-2" />
            ) : (
              <div className="grid size-64 max-w-full place-items-center rounded-lg border border-dashed border-line text-sm text-muted">{x.waiting}</div>
            )}
            <p className="max-w-sm text-sm text-muted">{x.scan}</p>
          </div>
        )}

        {s?.provider === "waha" && !waiting && s.status !== "WORKING" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{s.status === "FAILED" ? x.failed : x.stopped}</p>
            <Button onClick={() => act("start")} disabled={busy}>
              {busy ? x.starting : x.start}
            </Button>
          </div>
        )}

        {s?.provider === "waha" && <p className="text-xs text-muted">{x.note}</p>}
        <div className="empty:hidden">
          <ErrorNote message={error} />
        </div>
      </div>
    </Card>
  );
}
