"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { choosesOwnPlan } from "@/lib/billing-api";
import { CHECKOUT_TEXT } from "@/lib/checkout-text";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";

/** Reminder for people with no plan, or whose paid plan still waits for payment (-> /checkout). */
export function PlanBanner() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const pathname = usePathname();
  const b = ONBOARD_TEXT[locale].banner;
  if (!choosesOwnPlan(user) || pathname === "/plan" || pathname.startsWith("/checkout")) return null;
  const sub = user?.subscription;
  if (sub && !sub.awaiting_payment) return null;

  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-highlight/60 px-4 py-2.5 text-center text-sm print:hidden">
      <span>{sub ? CHECKOUT_TEXT[locale].banner.text(sub.plan.name) : b.noPlan}</span>
      <Link href={sub ? "/checkout" : "/pricing"} className="font-semibold text-primary-hover underline-offset-2 hover:underline">
        {sub ? CHECKOUT_TEXT[locale].banner.action : b.choose}
      </Link>
    </div>
  );
}
