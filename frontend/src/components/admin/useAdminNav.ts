import {
  BellIcon,
  CardIcon,
  ChartIcon,
  ChatIcon,
  CheckListIcon,
  ClockIcon,
  HomeIcon,
  UniversityIcon,
  UserIcon,
} from "@/components/icons";
import { ORG_TEXT } from "@/lib/admin-org-text";
import { ADMIN_TEXT } from "@/lib/admin-text";
import { useLocale } from "@/lib/locale";
import { RN_TEXT } from "@/lib/rn-text";
import { RS_TEXT } from "@/lib/rs-text";

/** The super admin's sidebar. New admin pages are added here. */
export function useAdminNav() {
  const { locale } = useLocale();
  const a = ADMIN_TEXT[locale].tabs;
  const org = ORG_TEXT[locale].tabs;
  const rs = RS_TEXT[locale].tabs;
  const rn = RN_TEXT[locale].tabs;
  return [
    { href: "/admin", label: a.overview, Icon: HomeIcon },
    { href: "/admin/users", label: a.users, Icon: UserIcon },
    { href: "/admin/institutions", label: org.institutions, Icon: UniversityIcon },
    { href: "/admin/subscriptions", label: org.billing, Icon: CardIcon },
    { href: "/admin/research", label: rs.research, Icon: CheckListIcon },
    { href: "/admin/support", label: rs.support, Icon: ChatIcon },
    { href: "/admin/reports", label: rn.reports, Icon: ChartIcon },
    { href: "/admin/notifications", label: rn.notifications, Icon: BellIcon },
    { href: "/admin/activity", label: a.activity, Icon: ClockIcon },
  ];
}
