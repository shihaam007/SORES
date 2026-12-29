// Super Admin navigation: shown in the sidebar under "Admin" (replaces the old top tabs).
// Kept to: Overview, Users, Clients, Subscriptions, Reports, Website analytics, Forms, Repositories, Notifications (broadcasts),
// WhatsApp (on/off switch). Other admin pages (universities, support, quota requests, activity) exist but are not listed.

import { BellIcon, CardIcon, ChartIcon, ChatIcon, FileIcon, GraduationIcon, HomeIcon, RepoIcon, UserIcon, UsersIcon } from "@/components/icons";
import { ADMIN_SECTIONS_TEXT } from "./admin-sections-text";
import { ANALYTICS_TEXT } from "./analytics-text";
import { ADMIN_TEXT } from "./admin-text";
import { ORG_TEXT } from "./admin-org-text";
import { CLIENTS_TEXT } from "./clients-text";
import type { Locale } from "./i18n";
import { RN_TEXT } from "./rn-text";
import { THESIS_TEXT } from "./thesis-text";

export function adminNav(locale: Locale) {
  const a = ADMIN_TEXT[locale].tabs;
  const s = ADMIN_SECTIONS_TEXT[locale];
  const v = ORG_TEXT[locale].billing.views;
  return [
    { href: "/admin", label: a.overview, Icon: HomeIcon },
    { href: "/admin/users", label: a.users, Icon: UsersIcon },
    { href: "/admin/clients", label: CLIENTS_TEXT[locale].nav, Icon: UserIcon },
    {
      href: "/admin/subscriptions",
      label: ORG_TEXT[locale].tabs.billing,
      Icon: CardIcon,
      // Sub-menu, shown under Subscriptions while one of its pages is open.
      children: [
        { href: "/admin/subscriptions", label: v.subscriptions },
        { href: "/admin/subscriptions/plans", label: v.plans },
        { href: "/admin/subscriptions/payments", label: v.payments },
        { href: "/admin/subscriptions/verifications", label: v.verifications },
      ],
    },
    { href: "/admin/reports", label: RN_TEXT[locale].tabs.reports, Icon: ChartIcon },
    { href: "/admin/analytics", label: ANALYTICS_TEXT[locale].nav, Icon: ChartIcon },
    { href: "/admin/forms", label: s.forms.nav, Icon: FileIcon },
    { href: "/admin/thesis", label: THESIS_TEXT[locale].admin.nav, Icon: GraduationIcon },
    { href: "/admin/repositories", label: s.repos.nav, Icon: RepoIcon },
    { href: "/admin/notifications", label: RN_TEXT[locale].tabs.notifications, Icon: BellIcon },
    { href: "/admin/whatsapp", label: "WhatsApp", Icon: ChatIcon },
  ];
}
