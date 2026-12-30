// Types + helpers for the admin API (/api/v1/admin/*). Matches backend/accounts/admin_views.py.

import { api, type Role } from "./api";

export type UserStatus = "active" | "deactivated" | "suspended" | "deleted";

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  locale: string;
  is_active: boolean;
  status: UserStatus;
  status_reason: string;
  status_changed_at: string | null;
  status_changed_by: { id: string; full_name: string; email: string } | null;
  date_joined: string;
  last_login: string | null;
  /** "lecturer" + a role other than lecturer = an open lecturer request from sign-up. */
  signup_type?: string;
  /** Set once a Super Admin deleted the account permanently (personal details erased, email freed). */
  anonymized_at?: string | null;
  /** Forms: Super Admin override of the monthly response limit (null = the plan's limit). */
  custom_responses_limit?: number | null;
  unlimited_responses?: boolean;
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Activity {
  id: string;
  actor: { id: string; full_name: string; email: string } | null;
  action: string;
  target_type: string;
  target_id: string;
  meta: { email?: string; reason?: string; from?: string; to?: string } & Record<string, unknown>;
  ip_address?: string | null;
  created_at: string;
}

export interface Overview {
  totals: {
    researchers: number;
    universities: number;
    research_projects: number;
    forms: number;
    pending_approvals: number;
  };
  pending_approvals: { institutions: number; quota_requests: number };
  users_by_role: Record<Role, number>;
  signups_last_30_days: { date: string; count: number }[];
  recent_activities: Activity[];
}

export const PAGE_SIZE = 20;

export interface UserQuery {
  search: string;
  role: string;
  status: string;
  joinedAfter: string;
  joinedBefore: string;
  ordering: string;
  page: number;
}

export function fetchOverview() {
  return api<Overview>("/admin/overview");
}

export function fetchUsers(q: UserQuery) {
  const p = new URLSearchParams({ page: String(q.page), page_size: String(PAGE_SIZE), ordering: q.ordering });
  if (q.search.trim()) p.set("search", q.search.trim());
  // "lecturer_requested" is not a role: it lists sign-ups waiting to be made lecturers.
  if (q.role === "lecturer_requested") p.set("lecturer_requested", "true");
  else if (q.role) p.set("role", q.role);
  if (q.status) p.set("status", q.status);
  if (q.joinedAfter) p.set("joined_after", q.joinedAfter);
  if (q.joinedBefore) p.set("joined_before", q.joinedBefore);
  return api<Paginated<AdminUser>>(`/admin/users?${p}`);
}

/** Action groups for the activity log filter; sent as `action_prefix` (e.g. "user." matches user.suspended). */
export const ACTIVITY_GROUPS = [
  "user",
  "security",
  "institution",
  "subscription",
  "plan",
  "research",
  "support",
  "notification",
  "settings",
] as const;
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];

export interface ActivityQuery {
  search: string;
  group: ActivityGroup | "";
  createdAfter: string;
  createdBefore: string;
  ordering: "-created_at" | "created_at";
  page: number;
}

/** GET admin/activities — backend/accounts/admin_views.py (AdminActivityListView + ActivityFilter). */
export function fetchActivities(q: ActivityQuery) {
  const p = new URLSearchParams({ page: String(q.page), page_size: String(PAGE_SIZE), ordering: q.ordering });
  if (q.search.trim()) p.set("search", q.search.trim());
  if (q.group) p.set("action_prefix", `${q.group}.`);
  if (q.createdAfter) p.set("created_after", q.createdAfter);
  if (q.createdBefore) p.set("created_before", q.createdBefore);
  return api<Paginated<Activity>>(`/admin/activities?${p}`);
}

const json = (body: unknown) => JSON.stringify(body);

export const userActions = {
  activate: (id: string, reason = "") => api<AdminUser>(`/admin/users/${id}/activate`, { method: "POST", body: json({ reason }) }),
  deactivate: (id: string, reason = "") => api<AdminUser>(`/admin/users/${id}/deactivate`, { method: "POST", body: json({ reason }) }),
  suspend: (id: string, reason: string) => api<AdminUser>(`/admin/users/${id}/suspend`, { method: "POST", body: json({ reason }) }),
  /** `currentPassword`: the acting admin's own password; the server asks for it to make a Super Admin. */
  changeRole: (id: string, role: Role, reason = "", currentPassword = "") => api<AdminUser>(`/admin/users/${id}/role`, { method: "PATCH", body: json({ role, reason, ...(currentPassword && { current_password: currentPassword }) }) }),
  remove: (id: string, reason: string) => api<AdminUser>(`/admin/users/${id}`, { method: "DELETE", body: json({ reason }) }),
  /** Second step after remove(): cannot be undone; frees the email for a new account. */
  deletePermanently: (id: string, reason: string) =>
    api<null>(`/admin/users/${id}/delete-permanently`, { method: "POST", body: json({ reason }) }),
  /** Monthly Forms response limit for this person (Super Admin only, enforced by the server). */
  responseQuota: (id: string, body: { unlimited_responses: boolean; custom_responses_limit?: number | null }) =>
    api<AdminUser>(`/admin/users/${id}/response-quota`, { method: "PATCH", body: json(body) }),
};
