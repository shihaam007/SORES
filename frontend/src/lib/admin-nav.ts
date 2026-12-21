// Super Admin navigation: shown in the sidebar under "Admin" (replaces the old top tabs).

import {
  ActivityIcon,
  CardIcon,
  ChartIcon,
  ChatIcon,
  CheckListIcon,
  GaugeIcon,
  HomeIcon,
  UniversityIcon,
  UsersIcon,
  BellIcon,
} from "@/components/icons";
import { ADMIN_TEXT } from "./admin-text";
import { ORG_TEXT } from "./admin-org-text";
import type { Locale } from "./i18n";
import { QUOTA_TEXT } from "./quota-text";
import { RN_TEXT } from "./rn-text";
import { RS_TEXT } from "./rs-text";

export function adminNav(locale: Locale) {
  const a = ADMIN_TEXT[locale].tabs;
  const org = ORG_TEXT[locale].tabs;
  return [
    { href: "/admin", label: a.overview, Icon: HomeIcon },
    { href: "/admin/users", label: a.users, Icon: UsersIcon },
    { href: "/admin/institutions", label: org.institutions, Icon: UniversityIcon },
    { href: "/admin/subscriptions", label: org.billing, Icon: CardIcon },
    { href: "/admin/research", label: RS_TEXT[locale].tabs.research, Icon: CheckListIcon },
    { href: "/admin/support", label: RS_TEXT[locale].tabs.support, Icon: ChatIcon },
    { href: "/admin/reports", label: RN_TEXT[locale].tabs.reports, Icon: ChartIcon },
    { href: "/admin/notifications", label: RN_TEXT[locale].tabs.notifications, Icon: BellIcon },
    { href: "/admin/quota-requests", label: QUOTA_TEXT[locale].nav, Icon: GaugeIcon },
    { href: "/admin/activity", label: a.activity, Icon: ActivityIcon },
  ];
}
