"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_TEXT } from "@/lib/admin-text";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { QUOTA_TEXT } from "@/lib/quota-text";
import { RN_TEXT } from "@/lib/rn-text";
import { RS_TEXT } from "@/lib/rs-text";
import { useLocale } from "@/lib/locale";

export function AdminTabs() {
  const pathname = usePathname();
  const { locale } = useLocale();
  const a = ADMIN_TEXT[locale].tabs;
  const org = ORG_TEXT[locale].tabs;
  const tabs = [
    { href: "/admin", label: a.overview },
    { href: "/admin/users", label: a.users },
    { href: "/admin/institutions", label: org.institutions },
    { href: "/admin/subscriptions", label: org.billing },
    { href: "/admin/research", label: RS_TEXT[locale].tabs.research },
    { href: "/admin/support", label: RS_TEXT[locale].tabs.support },
    { href: "/admin/reports", label: RN_TEXT[locale].tabs.reports },
    { href: "/admin/notifications", label: RN_TEXT[locale].tabs.notifications },
    { href: "/admin/quota-requests", label: QUOTA_TEXT[locale].tab },
    { href: "/admin/activity", label: a.activity },
  ];
  return (
    <nav className="mb-8 flex gap-1 overflow-x-auto border-b border-line" aria-label="Admin">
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
  );
}
