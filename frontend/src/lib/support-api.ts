// Typed client for support tickets. Matches backend/support/views.py.

import type { Paginated } from "./admin-api";
import { api } from "./api";

export type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";
export type TicketCategory = "technical" | "account" | "billing" | "research" | "complaint" | "other";
export type TicketPriority = "low" | "normal" | "high" | "urgent";

export const TICKET_STATUSES: TicketStatus[] = ["open", "in_progress", "waiting_user", "resolved", "closed"];
export const CATEGORIES: TicketCategory[] = ["technical", "account", "billing", "research", "complaint", "other"];
export const PRIORITIES: TicketPriority[] = ["low", "normal", "high", "urgent"];
export const USER_PRIORITIES: TicketPriority[] = ["low", "normal", "high"];

type Who = { id: string | null; full_name: string; email: string } | null;

export interface TicketMessage {
  id: string;
  author: Who;
  body: string;
  from_staff: boolean;
  internal: boolean;
  created_at: string;
}

export interface Ticket {
  id: string;
  reference: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  requester: Who;
  institution: { id: string; name: string } | null;
  assigned_to: Who;
  last_activity_at: string;
  resolved_at: string | null;
  created_at: string;
  messages: TicketMessage[];
}

export interface SupportSummary {
  by_status: Record<TicketStatus, number>;
  open_by_category: Partial<Record<TicketCategory, number>>;
  open_by_priority: Partial<Record<TicketPriority, number>>;
  unassigned: number;
  assigned_to_me: number;
}

type Params = Record<string, string | number | boolean | string[] | undefined>;

function qs(params: Params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
    else if (v !== undefined && v !== "") p.set(k, String(v));
  }
  return p.toString();
}

const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });

export const supportApi = {
  // the person's own tickets
  mine: (p: Params) => api<Paginated<Ticket>>(`/support/tickets?${qs(p)}`),
  get: (id: string) => api<Ticket>(`/support/tickets/${id}`),
  create: (body: { subject: string; category: TicketCategory; priority: TicketPriority; body: string }) =>
    post<Ticket>("/support/tickets", body),
  reply: (id: string, body: string) => post<Ticket>(`/support/tickets/${id}/reply`, { body }),
  close: (id: string) => post<Ticket>(`/support/tickets/${id}/close`),

  // super admin
  summary: () => api<SupportSummary>("/admin/support/summary"),
  all: (p: Params) => api<Paginated<Ticket>>(`/admin/support/tickets?${qs(p)}`),
  staffGet: (id: string) => api<Ticket>(`/admin/support/tickets/${id}`),
  staffReply: (id: string, body: { body: string; internal: boolean; status?: TicketStatus }) =>
    post<Ticket>(`/admin/support/tickets/${id}/reply`, body),
  update: (id: string, body: Partial<Pick<Ticket, "status" | "priority" | "category">>) =>
    api<Ticket>(`/admin/support/tickets/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  assign: (id: string, assigned_to: string | null) => post<Ticket>(`/admin/support/tickets/${id}/assign`, { assigned_to }),
};

/** Reads ?open=<id> once (notification links). Avoids useSearchParams so the page needs no Suspense boundary. */
export function openParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("open");
}
