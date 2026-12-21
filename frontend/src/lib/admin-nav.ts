// Super Admin navigation: shown in the sidebar under "Admin" (replaces the old top tabs).
// Kept to: Overview, Users, Clients, Subscriptions, Reports, Forms, Repositories. Other admin pages
// (universities, support, notifications, quota requests, activity) still exist but are not listed.

import { CardIcon, ChartIcon, FileIcon, HomeIcon, RepoIcon, UserIcon, UsersIcon } from "@/components/icons";
import { ADMIN_SECTIONS_TEXT } from "./admin-sections-text";
import { ADMIN_TEXT } from "./admin-text";
import { ORG_TEXT } from "./admin-org-text";
import { CLIENTS_TEXT } from "./clients-text";
import type { Locale } from "./i18n";
import { RN_TEXT } from "./rn-text";

export function adminNav(locale: Locale) {
  const a = ADMIN_TEXT[locale].tabs;
  const s = ADMIN_SECTIONS_TEXT[locale];
  return [
    { href: "/admin", label: a.overview, Icon: HomeIcon },
    { href: "/admin/users", label: a.users, Icon: UsersIcon },
    { href: "/admin/clients", label: CLIENTS_TEXT[locale].nav, Icon: UserIcon },
    { href: "/admin/subscriptions", label: ORG_TEXT[locale].tabs.billing, Icon: CardIcon },
    { href: "/admin/reports", label: RN_TEXT[locale].tabs.reports, Icon: ChartIcon },
    { href: "/admin/forms", label: s.forms.nav, Icon: FileIcon },
    { href: "/admin/repositories", label: s.repos.nav, Icon: RepoIcon },
  ];
}
