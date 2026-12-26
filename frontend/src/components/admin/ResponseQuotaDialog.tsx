"use client";

import { useState } from "react";
import { Dialog } from "@/components/admin/AdminKit";
import { userActions, type AdminUser } from "@/lib/admin-api";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

/** Super Admin: one person's monthly Forms response limit (Unlimited, a custom number, or the plan's limit). */

export const QUOTA_TEXT: Record<Locale, Record<string, string>> = {
  en: {
    action: "Response limit",
    title: "Monthly response limit",
    unlimited: "Unlimited responses",
    custom: "Custom monthly responses limit",
    hint: "Leave empty to use the limit of this person's plan.",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    invalid: "Enter a whole number of 1 or more, or leave it empty.",
    saved: "Response limit saved.",
  },
  so: {
    action: "Xadka jawaabaha",
    title: "Xadka jawaabaha bishii",
    unlimited: "Jawaabo aan xad lahayn",
    custom: "Xad gaar ah oo jawaabaha bishii",
    hint: "Banaan u daa si loo isticmaalo xadka qorshaha qofkan.",
    save: "Kaydi",
    saving: "Waa la kaydinayaa…",
    cancel: "Jooji",
    invalid: "Geli tiro dhan oo 1 ama ka badan, ama banaan u daa.",
    saved: "Xadka jawaabaha waa la kaydiyay.",
  },
  ar: {
    action: "حد الردود",
    title: "حد الردود الشهري",
    unlimited: "ردود غير محدودة",
    custom: "حد شهري مخصص للردود",
    hint: "اتركه فارغاً لاستخدام حد خطة هذا الشخص.",
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    cancel: "إلغاء",
    invalid: "أدخل عدداً صحيحاً 1 أو أكثر، أو اتركه فارغاً.",
    saved: "تم حفظ حد الردود.",
  },
};

export function ResponseQuotaDialog({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: (message: string) => void }) {
  const { locale, t } = useLocale();
  const x = QUOTA_TEXT[locale];
  const [unlimited, setUnlimited] = useState(!!user.unlimited_responses);
  const [limit, setLimit] = useState(user.custom_responses_limit != null ? String(user.custom_responses_limit) : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const raw = limit.trim();
    const value = raw === "" ? null : Number(raw);
    if (!unlimited && value !== null && (!Number.isInteger(value) || value < 1)) {
      setError(x.invalid);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await userActions.responseQuota(user.id, { unlimited_responses: unlimited, ...(unlimited ? {} : { custom_responses_limit: value }) });
      onDone(x.saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
      setPending(false);
    }
  }

  return (
    <Dialog
      title={x.title}
      subtitle={user.email}
      error={error}
      pending={pending}
      confirmLabel={x.save}
      cancelLabel={x.cancel}
      pendingLabel={x.saving}
      onSubmit={save}
      onClose={onClose}
    >
      <label className="flex items-center gap-2.5 text-sm font-medium">
        <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
        {x.unlimited}
      </label>
      <div>
        <label htmlFor="custom-limit" className={`text-sm font-medium ${unlimited ? "text-muted" : ""}`}>
          {x.custom}
        </label>
        <input
          id="custom-limit"
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          value={limit}
          disabled={unlimited}
          onChange={(e) => setLimit(e.target.value)}
          placeholder="500"
          className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none focus:border-primary-hover focus:ring-2 focus:ring-highlight disabled:bg-soft/60 disabled:text-muted"
        />
        <p className="mt-1.5 text-xs text-muted">{x.hint}</p>
      </div>
    </Dialog>
  );
}
