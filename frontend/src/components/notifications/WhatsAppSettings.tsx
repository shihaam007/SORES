"use client";

import { useEffect, useState } from "react";
import { Switch } from "@/components/forms/parts";
import { Card, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

/**
 * Super Admin: switch WhatsApp notices (welcome after sign-up, monthly response limit reached) on or off.
 * The API URL and token live only in the server's .env; this card only shows whether they are there.
 */

const TEXT: Record<Locale, { title: string; label: string; body: string; ready: string; missing: string; saved: string }> = {
  en: {
    title: "WhatsApp",
    label: "Send WhatsApp messages",
    body: "A welcome message after sign-up and a notice when someone's monthly response limit runs out. Only people who gave a WhatsApp number get them.",
    ready: "Server connected: WhatsApp API details are set.",
    missing: "The server does not have WHATSAPP_API_URL and WHATSAPP_API_TOKEN yet, so nothing is sent even when this is on.",
    saved: "Saved.",
  },
  so: {
    title: "WhatsApp",
    label: "Dir fariimaha WhatsApp",
    body: "Fariin soo dhaweyn ah marka qof is-diiwaangeliyo, iyo ogeysiis marka xadka jawaabaha bishu dhammaado. Waxaa helaya oo keliya dadka bixiyay lambar WhatsApp.",
    ready: "Serverku wuu diyaar yahay: xogta WhatsApp API waa la geliyay.",
    missing: "Serverka weli kuma jiraan WHATSAPP_API_URL iyo WHATSAPP_API_TOKEN, sidaas darteed waxba lama dirayo xitaa haddii uu shidan yahay.",
    saved: "Waa la kaydiyay.",
  },
  ar: {
    title: "واتساب",
    label: "إرسال رسائل واتساب",
    body: "رسالة ترحيب بعد التسجيل، وتنبيه عند انتهاء حد الردود الشهري. تصل فقط لمن أعطى رقم واتساب.",
    ready: "الخادم جاهز: بيانات WhatsApp API موجودة.",
    missing: "الخادم ما فيه WHATSAPP_API_URL و WHATSAPP_API_TOKEN بعد، لذلك لن يُرسل شيء حتى لو كان مفعّلاً.",
    saved: "تم الحفظ.",
  },
};

interface SettingsResponse {
  settings: { key: string; value: unknown }[];
  integrations?: { whatsapp?: boolean };
}

/** `page`: on its own page (/admin/whatsapp), which already has the WhatsApp heading. */
export function WhatsAppSettings({ page = false }: { page?: boolean }) {
  const { locale, t } = useLocale();
  const x = TEXT[locale];
  const [on, setOn] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [hidden, setHidden] = useState(false);

  function apply(res: SettingsResponse) {
    setOn(res.settings.find((s) => s.key === "whatsapp_enabled")?.value === true);
    setReady(!!res.integrations?.whatsapp);
  }

  useEffect(() => {
    api<SettingsResponse>("/admin/settings")
      .then(apply)
      .catch(() => setHidden(true)); // no permission to manage settings: hide the card
  }, []);

  async function toggle(value: boolean) {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      apply(await api<SettingsResponse>("/admin/settings", { method: "PATCH", body: JSON.stringify({ whatsapp_enabled: value }) }));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setBusy(false);
    }
  }

  if (hidden || on === null) return null;
  return (
    <Card className={page ? "p-5 sm:p-6" : "mb-8 p-5 sm:p-6"}>
      {!page && <h2 className="mb-4 font-display text-xl">{x.title}</h2>}
      <Switch id="whatsapp-enabled" checked={on} onChange={toggle} disabled={busy} label={x.label} description={x.body} />
      <p
        className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${ready ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
      >
        {ready ? x.ready : x.missing}
      </p>
      {saved && (
        <p role="status" className="mt-3 text-sm text-muted">
          {x.saved}
        </p>
      )}
      <div className="mt-3 empty:hidden">
        <ErrorNote message={error} />
      </div>
    </Card>
  );
}
