// Self-service plans for onboarding. Matches backend/billing/views.py (MyPlansView, MySubscriptionView).
// Plan names, prices and limits always come from the Admin plan settings: nothing is hard-coded here.

import type { Interval } from "./admin-org-api";
import { api, type Role, type User } from "./api";

/** A plan as backend/billing/university.py `plan_payload` sends it (prices per billing period). */
export interface PricedPlan {
  id: string;
  slug: string;
  name: string;
  description: string;
  currency: string;
  monthly_price: string | null;
  yearly_price: string | null;
  yearly_saving_percent: number | null;
  trial_enabled: boolean;
  trial_days: number;
  is_free?: boolean;
  custom?: boolean;
  audience?: "individual" | "institution";
  limits: Partial<Record<string, number | null>>;
  features: Record<string, boolean>;
}

/** A self-service plan: the admin fields plus the per-period prices of `plan_payload`. */
export interface PublicPlan extends PricedPlan {
  price: string | null;
  interval: Interval;
  is_free: boolean;
  audience: "individual" | "institution";
  segment: "academic" | "industry";
}

/** GET public/plans — the public pricing page (no sign-in). */
export interface PublicPricing {
  academic: PublicPlan[];
  industry: PublicPlan[];
  individual: PublicPlan[];
  institution: PublicPlan[];
  trial_days: number;
}

export type PayMethod = "waafi_evc" | "zaad" | "sahal" | "cash";

export interface PlansResponse {
  plans: PublicPlan[];
  payment_methods: { value: PayMethod; label: string }[];
  /** Set by the Super Admin in System settings (e.g. the EVC merchant number). */
  payment_instructions: string;
}

export interface MySubscription {
  id: string;
  plan: {
    id: string;
    slug: string;
    name: string;
    price: string | null;
    yearly_price: string | null;
    currency: string;
    interval: Interval;
    is_free: boolean;
  };
  billing_period: Interval;
  status: "active" | "suspended" | "expired" | "cancelled";
  awaiting_payment: boolean;
  current_period_end: string | null;
  pending_payment: { provider: PayMethod; reference: string; amount: string; currency: string } | null;
}

export const billingApi = {
  plans: () => api<PlansResponse>("/billing/plans"),
  pricing: () => api<PublicPricing>("/public/plans", {}, false),
  mine: () => api<{ subscription: MySubscription | null }>("/billing/me"),
  choose: (body: { plan: string; billing_period?: Interval; provider?: PayMethod | ""; reference?: string }) =>
    api<{ subscription: MySubscription | null }>("/billing/me", { method: "POST", body: JSON.stringify(body) }),
};

/** Students and independent researchers pick their own plan; others are covered by a university or the SORES team. */
export function choosesOwnPlan(user: Pick<User, "role" | "institution"> | null | undefined) {
  const selfService: Role[] = ["student", "researcher"];
  return !!user && selfService.includes(user.role) && !user.institution;
}

/** The paid plan to highlight for an account type (by price: the cheapest paid plan for students, the next for researchers). */
export function recommendedPlan(plans: PublicPlan[], signupType: string | undefined) {
  const paid = plans.filter((p) => !p.is_free && p.price !== null).sort((a, b) => Number(a.price) - Number(b.price));
  if (!paid.length) return null;
  if (signupType === "student") return paid[0].slug;
  return paid[Math.min(1, paid.length - 1)].slug;
}
