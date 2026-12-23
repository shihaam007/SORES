"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { canManageUniversity } from "@/lib/reports-api";
import { RN_TEXT } from "@/lib/rn-text";
import { KINDS_TEXT } from "@/lib/kinds-text";
import { UNI_TEXT } from "@/lib/uni-text";

const BILLING = "/university/billing";

/**
 * University admin area (the backend checks too). While University Pro is not open for the
 * university (trial over, payment waiting, suspended…) only the billing page is available.
 */
export default function UniversityLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { locale } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const u = RN_TEXT[locale].university;
  const k = KINDS_TEXT[locale].admin;
  const kind = user?.university?.kind ?? user?.institution?.kind ?? "university";
  const uni = user?.university ?? null;
  
  const allowed = canManageUniversity(user) || (!!uni && user?.role === "inst_admin");
  const entitled = canManageUniversity(user) && (uni ? uni.entitled : true);

  useEffect(() => {
    if (user && !allowed) router.replace("/dashboard");
    else if (user && allowed && !entitled && pathname !== BILLING) router.replace(BILLING);
  }, [user, allowed, entitled, pathname, router]);

  if (!allowed) return null;
  if (!entitled && pathname !== BILLING) return null;
  const name = user?.institution?.name ?? uni?.name ?? "";
  const tabs = [
    ...(entitled
      ? [
          { href: "/university", label: u.views.reports },
          { href: "/university/members", label: k.tabs.members },
          { href: "/university/departments", label: k.tabs.departments },
          { href: "/university/research", label: k.tabs.research },
          { href: "/university/notifications", label: u.views.notifications },
        ]
      : []),
    ...(uni ? [{ href: BILLING, label: UNI_TEXT[locale].billing.tab }] : []),
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <PageHeader
        eyebrow={kind === "organization" ? k.orgNav : RN_TEXT[locale].nav.university}
        title={u.title(name)}
        subtitle={KINDS_TEXT[locale].dashboard.adminText}
      />
      <nav className="mb-8 mt-6 flex gap-1 overflow-x-auto border-b border-line" aria-label={kind === "organization" ? k.orgNav : RN_TEXT[locale].nav.university}>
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
