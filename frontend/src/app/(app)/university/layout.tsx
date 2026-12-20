"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { canManageUniversity } from "@/lib/reports-api";
import { RN_TEXT } from "@/lib/rn-text";

/** University admin area: only for admins of a university (the backend checks too). */
export default function UniversityLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { locale } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const u = RN_TEXT[locale].university;
  const allowed = canManageUniversity(user);

  useEffect(() => {
    if (user && !allowed) router.replace("/dashboard");
  }, [user, allowed, router]);

  if (!allowed || !user?.institution) return null;
  const tabs = [
    { href: "/university", label: u.views.reports },
    { href: "/university/notifications", label: u.views.notifications },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <PageHeader eyebrow={RN_TEXT[locale].nav.university} title={u.title(user.institution.name)} subtitle={u.subtitle} />
      <nav className="mb-8 mt-6 flex gap-1 overflow-x-auto border-b border-line" aria-label={RN_TEXT[locale].nav.university}>
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm transition-colors ${
                active ? "border-accent font-medium text-primary" : "border-transparent text-muted hover:text-primary"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
