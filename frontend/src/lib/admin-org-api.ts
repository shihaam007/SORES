// Typed client for admin institutions + billing APIs.
// Matches backend/institutions/views.py and backend/billing/views.py.

import { api } from "./api";
import type { Paginated } from "./admin-api";

export type InstitutionStatus = "pending" | "approved" | "rejected" | "suspended";
export type SubStatus =
  | "trial"
  | "pending_payment"
  | "pending_verification"
  | "active"
  | "rejected"
  | "suspended"
  | "expired"
  | "cancelled";
export type PayStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";
export type Provider = "waafi_evc" | "zaad" | "sahal" | "card" | "stripe" | "cash" | "manual";
export type Audience = "individual" | "institution";
export type Segment = "academic" | "industry";
export type Interval = "month" | "year";

// Only what the server enforces (backend/billing/entitlements.py); empty = no limit.
export const LIMIT_KEYS = ["max_projects", "max_forms", "max_responses_per_month", "max_collaborators"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export const FEATURE_KEYS = ["ai_assistant", "csv_export", "excel_export"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const PROVIDERS: Provider[] = ["waafi_evc", "zaad", "sahal", "card", "stripe", "cash", "manual"];
export const PAY_STATUSES: PayStatus[] = ["pending", "paid", "failed", "cancelled", "refunded"];
export const SUB_STATUSES: SubStatus[] = [
  "trial",
  "pending_payment",
  "pending_verification",
  "active",
  "rejected",
  "suspended",
  "expired",
  "cancelled",
];
export const INSTITUTION_STATUSES: InstitutionStatus[] = ["pending", "approved", "rejected", "suspended"];

/** A payment waiting for the Super Admin to verify it. */
export interface PendingPayment {
  id: string;
  amount: string;
  currency: string;
  provider: Provider;
  reference: string;
  created_at: string;
}

export interface PlanBrief {
  id: string;
  name: string;
  slug: string;
  price: string | null;
  /** University plans: the yearly price (often discounted). */
  yearly_price: string | null;
  currency: string;
  interval: Interval;
  is_free: boolean;
}

export interface Plan extends PlanBrief {
  trial_enabled: boolean;
  description: string;
  audience: Audience;
  segment: Segment;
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
  billing_period: Interval;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  status_reason: string;
  pending_payment: PendingPayment | null;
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
  suspension_reason: string;
  decided_at: string | null;
  decided_by: { id: string; full_name: string } | null;
  students_count: number;
  lecturers_count: number;
  admins_count: number;
  trial_used: boolean;
  kind?: "university" | "organization";
  members_count?: number;
  pending_count?: number;
  subscription: SubscriptionBrief | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  owner: { type: "user" | "institution"; id: string; name: string; email: string };
  plan: PlanBrief;
  status: SubStatus;
  billing_period: Interval;
  started_at: string;
  current_period_start: string;
  current_period_end: string | null;
  trial_ends_at: string | null;
  period_expired: boolean;
  status_reason: string;
  cancelled_at: string | null;
  latest_payment_status: PayStatus | null;
  pending_payment: PendingPayment | null;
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
  /** Online checkout: "waafipay"; empty for payments recorded by hand. */
  gateway: string;
  /** Our unique reference sent to the gateway. */
  merchant_reference: string | null;
  gateway_transaction_id: string;
  gateway_status: string;
  failure_reason: string;
  payer_account: string;
  /** When the server confirmed it with the gateway. */
  verified_at: string | null;
}

/** GET/PUT admin/billing/payment-methods */
export interface PaymentMethodsAdmin {
  methods: import("./billing-api").CheckoutMethodState[];
  gateway: { name: string; configured: boolean; cards: boolean; environment: "sandbox" | "production"; webhooks: boolean; webhook_url: string };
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
  segment: Segment;
  price: string | null;
  yearly_price: string | null;
  trial_enabled: boolean;
  currency: string;
  interval: Interval;
  limits: Record<string, number | null>;
  features: Record<string, boolean>;
  is_active: boolean;
}

export type Params = Record<string, string | number | boolean | undefined | null>;

export function qs(params: Params) {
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
  suspend: (id: string, reason: string) => post<Institution>(`/admin/institutions/${id}/suspend`, { reason }),
  activate: (id: string) => post<Institution>(`/admin/institutions/${id}/activate`),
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
  subscriptionAction: (
    id: string,
    action: "activate" | "suspend" | "cancel" | "grant-trial" | "end-trial",
    reason: string,
  ) =>
    post<Subscription>(`/admin/subscriptions/${id}/${action}`, { reason }),
  changePlan: (id: string, plan: string) => post<Subscription>(`/admin/subscriptions/${id}/change-plan`, { plan }),
  payments: (p: Params) => api<Paginated<Payment>>(`/admin/payments?${qs(p)}`),
  createPayment: (body: Record<string, string>) => post<Payment>("/admin/payments", body),
  setPaymentStatus: (id: string, status: PayStatus, note: string) =>
    patch<Payment>(`/admin/payments/${id}/status`, { status, note }),
  approvePayment: (id: string) => post<Payment>(`/admin/payments/${id}/approve`),
  /** Online payments: ask the gateway again (never marked paid by hand). */
  checkPayment: (id: string) => post<Payment>(`/admin/payments/${id}/check`),
  paymentMethods: () => api<PaymentMethodsAdmin>("/admin/billing/payment-methods"),
  setPaymentMethods: (disabled: string[]) =>
    api<PaymentMethodsAdmin>("/admin/billing/payment-methods", { method: "PUT", body: JSON.stringify({ disabled }) }),
  rejectPayment: (id: string, reason: string) => post<Payment>(`/admin/payments/${id}/reject`, { reason }),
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

/** Price for the billing period a subscription uses (university plans can be billed yearly). */
export function formatSubPrice(
  plan: Pick<PlanBrief, "price" | "yearly_price" | "currency" | "interval" | "is_free">,
  period: Interval,
  locale: string,
  labels: { free: string; custom: string; interval: Record<Interval, string> },
) {
  if (period === "year" && plan.yearly_price) return `${formatMoney(plan.yearly_price, plan.currency, locale)} ${labels.interval.year}`;
  return formatPrice(plan, locale, labels);
}

export function formatMoney(amount: string, currency: string, locale: string) {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(amount));
  } catch {
    return `${amount} ${currency}`;
  }
}
