"use client";

import { PlanPicker } from "@/components/onboarding/PlanPicker";
import { PlanUsageCard } from "@/components/onboarding/PlanUsage";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/lib/auth";
import { choosesOwnPlan } from "@/lib/billing-api";
import { useLocale } from "@/lib/locale";
import { ONBOARD_TEXT } from "@/lib/onboard-text";

/** Finish (or check) the plan choice later: the same picker as step 3 of sign-up. */
export default function PlanPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const o = ONBOARD_TEXT[locale];
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-8 sm:py-14">
      {user?.plan_usage && <PlanUsageCard usage={user.plan_usage} />}
      {choosesOwnPlan(user) || user?.subscription ? (
        <PlanPicker />
      ) : (
        <PageHeader title={o.pageTitle} subtitle={o.managed} />
      )}
    </div>
  );
}
