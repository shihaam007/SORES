"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useLocale } from "@/lib/locale";
import { UNI_TEXT, timeUntil } from "@/lib/uni-text";

/** University admins: trial countdown, payment waiting for verification, or University Pro locked. */
export function UniversityBanner() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const pathname = usePathname();
  const uni = user?.role === "inst_admin" ? user.university : null;
  if (!uni || pathname === "/university/billing") return null;
  const t = UNI_TEXT[locale];
  let text: string | null = null;
  if (uni.subscription_status === "trial" && uni.entitled && uni.trial_ends_at) {
    const left = timeUntil(uni.trial_ends_at);
    text = t.banner.trial(t.billing.timeLeft(left.days, left.hours));
  } else if (!uni.entitled) {
    text = uni.subscription_status === "pending_verification" ? t.banner.pending : t.banner.locked;
  }
  if (!text) return null;
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line px-4 py-2.5 text-center text-sm print:hidden ${
        uni.entitled ? "bg-highlight/60" : "bg-amber-50"
      }`}
    >
      <span>{text}</span>
      <Link href="/university/billing" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
        {t.banner.action}
      </Link>
    </div>
  );
}
