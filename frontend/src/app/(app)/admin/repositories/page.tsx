"use client";

import { useState } from "react";
import { ReviewBoard, type View } from "@/components/research/ReviewBoard";
import { ADMIN_SECTIONS_TEXT } from "@/lib/admin-sections-text";
import { useLocale } from "@/lib/locale";

/** Super Admin → Repositories: approve research into the repository, and every publication request. */
export default function AdminRepositoriesPage() {
  const { locale } = useLocale();
  const r = ADMIN_SECTIONS_TEXT[locale].repos;
  const [view, setView] = useState<View>("to_review");
  const tabs: [View, string][] = [
    ["to_review", r.tabs.approval],
    ["all", r.tabs.requests],
  ];
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="font-display text-[32px] leading-tight">{r.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{r.subtitle}</p>
      <div role="tablist" className="mt-8 mb-4 inline-flex rounded-full border border-line bg-white p-1">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition-colors ${
              view === key ? "bg-primary text-white" : "text-muted hover:text-primary"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Keyed so each tab starts with its own filters. */}
      <ReviewBoard key={view} view={view} />
    </div>
  );
}
