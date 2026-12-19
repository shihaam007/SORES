"use client";

import { EmptyState } from "@/components/EmptyState";
import { BookmarkIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";

export default function SavedPapersPage() {
  const { t } = useLocale();
  const p = t.savedPage;
  return <EmptyState title={p.title} heading={p.emptyTitle} body={p.emptyBody} cta={p.cta} icon={<BookmarkIcon />} />;
}
