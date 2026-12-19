"use client";

import type { Messages } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

export function ComingSoon({ page, phase }: { page: keyof Messages["pages"]; phase: number }) {
  const { t } = useLocale();
  const { title, desc } = t.pages[page];

  return (
    <div className="mx-auto max-w-4xl px-8 py-16">
      <h1 className="font-display text-3xl font-bold text-navy">{title}</h1>
      <div className="mt-8 rounded-xl border border-dashed border-line bg-white p-10 text-center">
        <p className="text-sm font-medium text-iris">
          {t.common.comingSoon} · {t.common.phase(phase)}
        </p>
        <p className="mx-auto mt-2 max-w-md text-muted">{desc}</p>
      </div>
    </div>
  );
}
