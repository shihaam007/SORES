"use client";

import type { Messages } from "@/lib/i18n";
import { useLocale } from "@/lib/locale";

/** Roadmap pages (forms, groups, repository) that are not built yet. */
export function ComingSoon({ page, phase }: { page: keyof Messages["pages"]; phase: number }) {
  const { t } = useLocale();
  const { title, desc } = t.pages[page];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-[1.1]">{title}</h1>
      <div className="mt-8 rounded-xl border border-dashed border-line bg-surface p-10 text-center">
        <p className="text-sm font-medium text-primary-hover">
          {t.common.comingSoon} · {t.common.phase(phase)}
        </p>
        <p className="mx-auto mt-2 max-w-md text-muted">{desc}</p>
      </div>
    </div>
  );
}
