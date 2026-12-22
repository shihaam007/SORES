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
  /** Plus / Pro / Scale per account type, from backend/billing/catalog.py (the one place prices are set). */
  catalog: Catalog;
}

export type AccountType = "academic" | "industry";
export type CatalogKey = "plus" | "pro" | "scale";
/** The four plan tiers, cheapest first (Free is not a catalog key: it has no price or billing). */
export type PlanTier = "free" | CatalogKey;
export const PLAN_TIERS: PlanTier[] = ["free", "plus", "pro", "scale"];

/** Plan limits the server enforces (backend/billing/entitlements.py). null = unlimited. */
export type PlanLimits = Partial<Record<"max_projects" | "max_forms" | "max_responses_per_month" | "max_collaborators", number | null>>;

/** One catalog plan for one account type. Display only: the server checks the plan and sets the price. */
export interface CatalogPlan {
  key: PlanTier;
  slug: string;
  name: string;
  description: string;
  /** Enforced limits for this plan. */
  limits: PlanLimits;
  /** Enforced on/off features, e.g. ai_assistant, csv_export. */
  features: Record<string, boolean>;
  per_user: boolean;
  recommended: boolean;
  currency: string;
  monthly: string;
  /** Monthly equivalent when billed yearly. */
  annual_monthly: string;
  annual_total: string;
}

/** One row of "Compare all features". kind says how to read it (see backend/billing/catalog.py COMPARE). */
export interface CompareRow {
  key: string;
  kind: "limit" | "feature" | "included" | "soon" | "university";
  /** For soon / university rows: the plans it belongs to. */
  tiers?: PlanTier[];
}

export interface CompareGroup {
  group: "research" | "surveys" | "ai" | "teams";
  rows: CompareRow[];
}

export interface Catalog {
  plans: Record<AccountType, CatalogPlan[]>;
  /** The Free plan (same shape, price 0). */
  free: CatalogPlan;
  compare: CompareGroup[];
  default_plan: CatalogKey;
  free_slug: string;
}

/** What a signed-in person's plan allows and has used (GET me -> plan_usage). */
export interface PlanUsage {
  tier: PlanTier | "university" | "staff" | "legacy";
  plan: string;
  limits: PlanLimits;
  features: Record<string, boolean>;
  used: { max_projects: number; max_forms: number; max_responses_per_month: number };
}

/** POST onboarding/complete — finish first-time set-up (JSON, or FormData when a photo is attached). */
export interface OnboardingInput {
  full_name: string;
  account_type: AccountType;
  /** A catalog key, or the free slug (Skip). */
  plan: CatalogKey | "free";
  billing_period: Interval;
  avatar?: File | null;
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
  status: "active" | "pending_payment" | "suspended" | "expired" | "cancelled";
  awaiting_payment: boolean;
  current_period_end: string | null;
  pending_payment: { provider: PayMethod; reference: string; amount: string; currency: string } | null;
}

/** Checkout (backend/billing/checkout.py). The server sets every price and confirms every payment. */
export type CheckoutMethod = "evc_plus" | "zaad" | "sahal" | "card" | "bank";
export type PaymentState = "pending" | "paid" | "failed" | "cancelled" | "refunded";

export interface CheckoutMethodState {
  key: CheckoutMethod;
  kind: "wallet" | "card" | "manual";
  enabled: boolean;
  available: boolean;
  /** Why it cannot be used: switched off by an admin, or the gateway has no credentials yet. */
  reason: "" | "disabled" | "not_configured";
}

export interface CheckoutPayment {
  id: string;
  reference: string;
  method: CheckoutMethod | string;
  status: PaymentState;
  amount: string;
  currency: string;
  failure_reason: string;
  payer_account: string;
  online: boolean;
  created_at: string;
  paid_at: string | null;
}

export interface CheckoutSummary {
  subscription: string;
  plan: { key: CatalogKey | ""; name: string; slug: string; per_user: boolean };
  account_type: AccountType;
  billing_period: Interval;
  seats: number;
  max_seats: number;
  /** Monthly price per user (annual billing: the monthly equivalent). */
  unit_monthly: string | null;
  /** What is charged now for one billing period. */
  total: string;
  currency: string;
  methods: CheckoutMethodState[];
  payment_instructions: string;
  latest_payment: CheckoutPayment | null;
}

export type PayResult =
  | { status: "redirect"; redirect_url: string; payment: CheckoutPayment }
  | { status: "awaiting_confirmation"; payment: CheckoutPayment };

export const checkoutApi = {
  get: () => api<CheckoutSummary>("/billing/checkout"),
  /** Pick a plan: Free is active at once (next = /dashboard); paid plans wait for payment (next = /checkout). */
  start: (body: { plan: PlanTier; billing_period: Interval; seats?: number }) =>
    api<{ status: string; next: string }>("/billing/checkout/start", { method: "POST", body: JSON.stringify(body) }),
  pay: (body: { method: CheckoutMethod; phone?: string; reference?: string; seats?: number }) =>
    api<PayResult>("/billing/checkout/pay", { method: "POST", body: JSON.stringify(body) }),
  cancel: () => api<{ detail: string }>("/billing/checkout/cancel", { method: "POST" }),
  status: (reference: string) =>
    api<{ payment: CheckoutPayment; subscription_status: string }>(`/billing/payments/${encodeURIComponent(reference)}`),
};

export const billingApi = {
  plans: () => api<PlansResponse>("/billing/plans"),
  pricing: () => api<PublicPricing>("/public/plans", {}, false),
  mine: () => api<{ subscription: MySubscription | null }>("/billing/me"),
  completeOnboarding: (input: OnboardingInput) => {
    const { avatar, ...fields } = input;
    if (!avatar) return api<User>("/onboarding/complete", { method: "POST", body: JSON.stringify(fields) });
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
    form.append("avatar", avatar);
    return api<User>("/onboarding/complete", { method: "POST", body: form });
  },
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
