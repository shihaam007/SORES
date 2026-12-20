"use client";

import { AdminTabs } from "@/components/admin/AdminTabs";
import { ReviewBoard } from "@/components/research/ReviewBoard";
import { useLocale } from "@/lib/locale";
import { RS_TEXT } from "@/lib/rs-text";

export default function AdminResearchPage() {
  const { locale } = useLocale();
  const r = RS_TEXT[locale].reviews;
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{r.adminTitle}</h1>
      <div className="mt-6">
        <AdminTabs />
      </div>
      <ReviewBoard />
    </div>
  );
}
