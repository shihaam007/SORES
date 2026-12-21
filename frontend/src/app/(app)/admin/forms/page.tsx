"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { ADMIN_SECTIONS_TEXT } from "@/lib/admin-sections-text";
import { useLocale } from "@/lib/locale";

/** Super Admin → Forms. The Forms feature has no backend yet: this page says so instead of showing made-up data. */
export default function AdminFormsPage() {
  const { locale } = useLocale();
  const f = ADMIN_SECTIONS_TEXT[locale].forms;
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{f.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{f.subtitle}</p>
      <div className="mt-8 rounded-xl border border-dashed border-line bg-surface p-10 text-center">
        <h2 className="font-display text-xl">{f.soonTitle}</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted">{f.soonBody}</p>
        <p className="mx-auto mt-4 max-w-xl text-xs text-muted">{f.limitsHint}</p>
        <Link href="/admin/subscriptions" className={buttonClass("outline", "md", "mt-5")}>
          {f.plans}
        </Link>
      </div>
    </div>
  );
}
