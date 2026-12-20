// Typed client for admin institutions + billing APIs.
// Matches backend/institutions/views.py and backend/billing/views.py.

import { api } from "./api";
import type { Paginated } from "./admin-api";

export type InstitutionStatus = "pending" | "approved" | "rejected";
export type SubStatus = "active" | "suspended" | "expired" | "cancelled";
export type PayStatus = "pending" | "paid" | "failed" | "refunded";
export type Provider = "waafi_evc" | "zaad" | "sahal" | "stripe" | "cash" | "manual";
export type Audience = "individual" | "institution";
export type Interval = "month" | "year";

export const LIMIT_KEYS = [
  "max_forms",
  "max_responses_per_form",
  "ai_searches_per_month",
  "pdf_chats",
  "storage_gb",
  "seats",
] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export const FEATURE_KEYS = [
  "auto_analysis_descriptive",
  "auto_analysis_crosstab",
  "auto_analysis_inferential",
  "ai_report",
  "groups",
  "repository",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const PROVIDERS: Provider[] = ["waafi_evc", "zaad", "sahal", "stripe", "cash", "manual"];
export const PAY_STATUSES: PayStatus[] = ["pending", "paid", "failed", "refunded"];
export const SUB_STATUSES: SubStatus[] = ["active", "suspended", "expired", "cancelled"];

export interface PlanBrief {
  id: string;
  name: string;
  slug: string;
  price: string | null;
  currency: string;
  interval: Interval;
  is_free: boolean;
}

export interface Plan extends PlanBrief {
  description: string;
  audience: Audience;
  limits: Partial<Record<string, number | null>>;
  features: Record<string, boolean>;
  is_active: boolean;
  subscribers_count: number;
  created_at: string;
}

export interface SubscriptionBrief {
  id: string;
  plan: PlanBrief;
  status: SubStatus;
  current_period_end: string | null;
  status_reason: string;
}

export interface Institution {
  id: string;
  name: string;
  slug: string;
  domain: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  country: string;
  city: string;
  message: string;
  verified: boolean;
  status: InstitutionStatus;
  rejection_reason: string;
  decided_at: string | null;
  decided_by: { id: string; full_name: string } | null;
  students_count: number;
  lecturers_count: number;
  admins_count: number;
  subscription: SubscriptionBrief | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  owner: { type: "user" | "institution"; id: string; name: string; email: string };
  plan: PlanBrief;
  status: SubStatus;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  period_expired: boolean;
  status_reason: string;
  cancelled_at: string | null;
  latest_payment_status: PayStatus | null;
  created_at: string;
}

export interface Payment {
  id: string;
  subscription: string;
  subscription_label: { owner: string; plan: string };
  provider: Provider;
  amount: string;
  currency: string;
  status: PayStatus;
  reference: string;
  note: string;
  paid_at: string | null;
  recorded_by: { id: string; full_name: string } | null;
  created_at: string;
}

export interface BillingSummary {
  subscriptions: Record<SubStatus, number>;
  payments: Record<PayStatus, { count: number; amount: Record<string, string> }>;
  revenue_paid: Record<string, string>;
  plans: { id: string; name: string; slug: string; subscribers: number }[];
}

export interface PlanInput {
  name: string;
  description: string;
  audience: Audience;
  price: string | null;
  currency: string;
  interval: Interval;
  limits: Record<string, number | null>;
  features: Record<string, boolean>;
  is_active: boolean;
}

type Params = Record<string, string | number | boolean | undefined | null>;

function qs(params: Params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return p.toString();
}

const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body: JSON.stringify(body) });

export const institutionsApi = {
  list: (p: Params) => api<Paginated<Institution>>(`/admin/institutions?${qs(p)}`),
  create: (body: Record<string, string | null>) => post<Institution>("/admin/institutions", body),
  approve: (id: string, plan: string | null) => post<Institution>(`/admin/institutions/${id}/approve`, plan ? { plan } : {}),
  reject: (id: string, reason: string) => post<Institution>(`/admin/institutions/${id}/reject`, { reason }),
  addAdmin: (id: string, email: string, full_name: string) =>
    post<{ user: { id: string; email: string; full_name: string }; temporary_password?: string }>(
      `/admin/institutions/${id}/admins`,
      full_name ? { email, full_name } : { email },
    ),
  suspendSubscription: (id: string, reason: string) =>
    post<Institution>(`/admin/institutions/${id}/suspend-subscription`, { reason }),
  activateSubscription: (id: string, reason: string) =>
    post<Institution>(`/admin/institutions/${id}/activate-subscription`, { reason }),
};

export const billingApi = {
  summary: () => api<BillingSummary>("/admin/billing/summary"),
  plans: (p: Params = {}) => api<Paginated<Plan>>(`/admin/plans?${qs({ page_size: 100, ...p })}`),
  createPlan: (body: PlanInput) => post<Plan>("/admin/plans", body),
  updatePlan: (id: string, body: Partial<PlanInput>) => patch<Plan>(`/admin/plans/${id}`, body),
  deletePlan: (id: string) => api<null>(`/admin/plans/${id}`, { method: "DELETE" }),
  subscriptions: (p: Params) => api<Paginated<Subscription>>(`/admin/subscriptions?${qs(p)}`),
  createSubscription: (owner_type: "user" | "institution", owner_id: string, plan: string) =>
    post<Subscription>("/admin/subscriptions", { owner_type, owner_id, plan }),
  subscriptionAction: (id: string, action: "activate" | "suspend" | "cancel", reason: string) =>
    post<Subscription>(`/admin/subscriptions/${id}/${action}`, { reason }),
  changePlan: (id: string, plan: string) => post<Subscription>(`/admin/subscriptions/${id}/change-plan`, { plan }),
  payments: (p: Params) => api<Paginated<Payment>>(`/admin/payments?${qs(p)}`),
  createPayment: (body: Record<string, string>) => post<Payment>("/admin/payments", body),
  setPaymentStatus: (id: string, status: PayStatus, note: string) =>
    patch<Payment>(`/admin/payments/${id}/status`, { status, note }),
};

/** "$4.00 / month", "Free", or "Custom". */
export function formatPrice(
  plan: Pick<PlanBrief, "price" | "currency" | "interval" | "is_free">,
  locale: string,
  labels: { free: string; custom: string; interval: Record<Interval, string> },
) {
  if (plan.price === null) return labels.custom;
  if (plan.is_free) return labels.free;
  return `${formatMoney(plan.price, plan.currency, locale)} ${labels.interval[plan.interval]}`;
}

export function formatMoney(amount: string, currency: string, locale: string) {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(amount));
  } catch {
    return `${amount} ${currency}`;
  }
}
