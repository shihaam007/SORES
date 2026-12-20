"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_TEXT } from "@/lib/admin-text";
import { useLocale } from "@/lib/locale";

export function AdminTabs() {
  const pathname = usePathname();
  const { locale } = useLocale();
  const a = ADMIN_TEXT[locale].tabs;
  const tabs = [
    { href: "/admin", label: a.overview },
    { href: "/admin/users", label: a.users },
  ];
  return (
    <nav className="mb-8 flex gap-1 border-b border-line" aria-label="Admin">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm transition-colors ${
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
