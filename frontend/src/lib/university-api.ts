// University registration and billing. Matches backend/institutions/views.py (PublicInstitutionPlansView,
// PublicInstitutionRegisterView) and backend/institutions/billing_views.py (InstitutionBillingView).
// Prices, billing options and the trial come from the backend (set by the Super Admin): nothing is hard-coded.

import type { InstitutionStatus, Interval, PayStatus, SubStatus } from "./admin-org-api";
import { api } from "./api";
import type { PayMethod } from "./billing-api";

export interface UniversityPlan {
  custom?: boolean;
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
  limits: Partial<Record<string, number | null>>;
  features: Record<string, boolean>;
  is_free?: boolean;
}

export interface PaymentOptions {
  plans: UniversityPlan[];
  payment_methods: { value: PayMethod; label: string }[];
  payment_instructions: string;
  trial_days: number;
}

export interface UniversityPayment {
  id: string;
  provider: PayMethod;
  amount: string;
  currency: string;
  status: PayStatus;
  reference: string;
  note: string;
  paid_at: string | null;
  created_at: string;
}

export interface UniversitySubscription {
  id: string;
  status: SubStatus;
  status_reason: string;
  entitled: boolean;
  plan: UniversityPlan;
  billing_period: Interval;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  pending_payment: UniversityPayment | null;
  payments: UniversityPayment[];
}

export interface UniversityBilling extends PaymentOptions {
  institution: { id: string; name: string; status: InstitutionStatus; rejection_reason: string; suspension_reason: string };
  subscription: UniversitySubscription | null;
}

export interface UniversityRegistration {
  kind?: "university" | "organization";
  name: string;
  domain?: string;
  country?: string;
  city?: string;
  contact_phone?: string;
  message?: string;
  admin_full_name: string;
  admin_email: string;
  admin_password: string;
  locale: string;
  plan: string;
  billing_period: Interval;
  start_trial: boolean;
  provider?: PayMethod | "";
  reference?: string;
}

export const universityApi = {
  plans: (kind = "university") => api<PaymentOptions>("/public/institutions/plans?kind=" + kind, {}, false),
  register: (body: UniversityRegistration) =>
    api<{ id: string; name: string; status: InstitutionStatus; admin_email: string; subscription: { status: SubStatus } }>(
      "/public/institutions/register",
      { method: "POST", body: JSON.stringify(body) },
      false,
    ),
  billing: () => api<UniversityBilling>("/institution/billing"),
  pay: (body: { billing_period: Interval; provider: PayMethod; reference: string; plan?: string }) =>
    api<UniversityBilling>("/institution/billing", { method: "POST", body: JSON.stringify(body) }),
};

/** The price for a billing period, or null when that option is not offered. */
export function priceFor(plan: UniversityPlan, period: Interval) {
  const p = period === "year" ? plan.yearly_price : plan.monthly_price;
  return p !== null && Number(p) > 0 ? p : null;
}
