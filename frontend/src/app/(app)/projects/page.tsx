"use client";

import { EmptyState } from "@/components/EmptyState";
import { FolderIcon } from "@/components/icons";
import { useLocale } from "@/lib/locale";

export default function ProjectsPage() {
  const { t } = useLocale();
  const p = t.projectsPage;
  return <EmptyState title={p.title} heading={p.emptyTitle} body={p.emptyBody} cta={p.cta} icon={<FolderIcon />} />;
}
