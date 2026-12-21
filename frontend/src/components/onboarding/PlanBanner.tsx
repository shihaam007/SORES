"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { choosesOwnPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";

/** Reminder for people who skipped step 3, or whose paid plan still waits for payment confirmation. */
export function PlanBanner() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const pathname = usePathname();
  const b = ONBOARD_TEXT[locale].banner;
  if (!choosesOwnPlan(user) || pathname === "/plan") return null;
  const sub = user?.subscription;
  if (sub && !sub.awaiting_payment) return null;

  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-highlight/60 px-4 py-2.5 text-center text-sm print:hidden">
      <span>{sub ? b.awaiting(sub.plan.name) : b.noPlan}</span>
      <Link href="/plan" className="font-semibold text-primary-hover underline-offset-2 hover:underline">
        {sub ? b.view : b.choose}
      </Link>
    </div>
  );
}
