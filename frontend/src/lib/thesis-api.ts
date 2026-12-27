import { api } from "./api";
import type { CheckoutMethod, CheckoutMethodState, CheckoutPayment, PayResult } from "./billing-api";

/** AI Thesis Agent (backend thesis/, specs/002-ai-thesis-agent). The server checks access on every call. */
export interface ThesisAccessState {
  has_access: boolean;
  /** Access was removed: theses can be read, not changed. */
  read_only: boolean;
  source: "" | "purchase" | "grant" | "staff";
  price: string;
  currency: string;
}

export interface ThesisCheckout {
  product: "thesis_agent";
  price: string;
  currency: string;
  access: ThesisAccessState;
  methods: CheckoutMethodState[];
  payment_instructions: string;
  latest_payment: CheckoutPayment | null;
}

export interface ThesisPaymentStatus {
  payment: CheckoutPayment;
  access: ThesisAccessState;
}

export interface AdminPerson {
  id: string;
  email: string;
  full_name: string;
}

export interface AdminThesisAccess {
  user: AdminPerson;
  source: "purchase" | "grant";
  active: boolean;
  payment: string | null;
  granted_by: AdminPerson | null;
  granted_at: string | null;
  revoked_by: AdminPerson | null;
  revoked_at: string | null;
  reason: string;
  theses: number;
}

export interface AdminThesisAccessPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: AdminThesisAccess[];
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const thesisApi = {
  access: () => api<ThesisAccessState>("/thesis/access"),
  checkout: () => api<ThesisCheckout>("/thesis/checkout"),
  pay: (body: { method: CheckoutMethod; phone?: string; reference?: string }) =>
    api<PayResult>("/thesis/checkout/pay", json(body)),
  paymentStatus: (id: string) => api<ThesisPaymentStatus>(`/thesis/checkout/status/${id}`),
  paymentByReference: (ref: string) => api<ThesisPaymentStatus>(`/thesis/checkout/payments/${encodeURIComponent(ref)}`),
};

export const thesisAdminApi = {
  list(query: { q?: string; source?: string; active?: string; page?: number }) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") p.set(k, String(v));
    return api<AdminThesisAccessPage>(`/admin/thesis/access?${p}`);
  },
  user: (userId: string) => api<{ has_access: boolean; access: AdminThesisAccess | null }>(`/admin/thesis/access/${userId}`),
  grant: (userId: string, reason: string) => api<AdminThesisAccess>("/admin/thesis/access", json({ user_id: userId, reason })),
  revoke: (userId: string, reason: string) => api<AdminThesisAccess>(`/admin/thesis/access/${userId}/revoke`, json({ reason })),
};

/** Event the sidebar listens to, so the lock disappears right after a purchase or grant. */
export const THESIS_ACCESS_EVENT = "sores:thesis-access";
