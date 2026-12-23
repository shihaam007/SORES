// Super Admin → Clients. Matches backend/billing/clients.py (AdminClientsView, AdminClientDetailView).

import type { InstitutionStatus, Interval, Payment, SubStatus, Subscription } from "./admin-org-api";
import { qs, type Params } from "./admin-org-api";
import { api, type Role } from "./api";

export type ClientKind = "individual" | "university" | "organization";
/** Academic (students, researchers, lecturers, universities) or Industry (companies, organizations). */
export type ClientSegment = "academic" | "industry";
type Money = Record<string, string>;

export interface ClientSubscription {
  id: string;
  status: SubStatus;
  plan: { id: string; name: string; slug: string; is_free: boolean };
  billing_period: Interval;
  started_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
}

export interface ClientRow {
  kind: ClientKind;
  id: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  segment: ClientSegment;
  /** How an individual signed up (student, researcher, lecturer, industry); empty for universities. */
  signup_type: string;
  /** User status for individuals, university status for universities. */
  account_status: string;
  role: Role | null;
  subscription: ClientSubscription | null;
  paid: Money;
  pending_payment: boolean;
  research: number;
  repositories: number | null;
  members: number | null;
  joined_at: string;
  last_login: string | null;
}

export interface ClientsSummary {
  total: number;
  individuals: number;
  universities: number;
  institutions: number;
  active: number;
  trial: number;
  awaiting_payment: number;
  revenue: Money;
}

export interface ClientsPage {
  count: number;
  results: ClientRow[];
  summary: ClientsSummary;
}

interface Person {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: Role;
  status: string;
  last_login: string | null;
  joined_at: string;
}

interface ResearchStats {
  total: number;
  published: number;
  requests: Record<string, number>;
  recent: { id: string; title: string; visibility: string; owner: string; created_at: string }[];
}

interface TicketStats {
  total: number;
  open: number;
  recent: { id: string; subject: string; status: string; created_at: string }[];
}

interface DetailBase {
  subscriptions: Subscription[];
  payments: Payment[];
  paid_total: Money;
  research: ResearchStats;
  support: TicketStats;
}

export interface IndividualDetail extends DetailBase {
  kind: "individual";
  profile: Person & {
    signup_type: string;
    locale: string;
    organization: string;
    research_interests: string;
    bio: string;
    status_reason: string;
  };
  repositories: { id: string; name: string; status: string; research: number; updated_at: string }[];
  sessions: number;
}

export interface UniversityDetail extends DetailBase {
  kind: "university" | "organization";
  profile: {
    id: string;
    name: string;
    domain: string;
    country: string;
    city: string;
    contact_name: string;
    contact_email: string;
    contact_phone: string;
    message: string;
    status: InstitutionStatus;
    verified: boolean;
    rejection_reason: string;
    suspension_reason: string;
    decided_at: string | null;
    joined_at: string;
  };
  members: {
    by_role: Record<string, number>;
    list: (Person & { membership_role: string; membership_status: string; member_since: string })[];
  };
}

export type ClientDetail = IndividualDetail | UniversityDetail;

export interface IndividualEdit {
  full_name: string;
  email: string;
  phone: string;
  organization: string;
  signup_type: string;
}

export interface UniversityEdit {
  name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  city: string;
  country: string;
}

const patch = (path: string, body: unknown) => api<unknown>(path, { method: "PATCH", body: JSON.stringify(body) });

export const clientsApi = {
  list: (p: Params) => api<ClientsPage>(`/admin/clients?${qs(p)}`),
  detail: (kind: ClientKind, id: string) => api<ClientDetail>(`/admin/clients/${kind}/${id}`),
  /** PATCH admin/users/{id}/profile */
  editIndividual: (id: string, body: Partial<IndividualEdit>) => patch(`/admin/users/${id}/profile`, body),
  /** PATCH admin/institutions/{id} */
  editUniversity: (id: string, body: Partial<UniversityEdit>) => patch(`/admin/institutions/${id}`, body),
};
