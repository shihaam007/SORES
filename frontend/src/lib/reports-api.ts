// Typed client for usage reports. Matches backend/core/reports.py.

import { api, type User } from "./api";

export interface DailyPoint {
  date: string;
  count: number;
}

export interface UsageReport {
  range: { from: string; to: string };
  users: { total: number; by_role: Record<string, number>; new: number; active: number };
  logins: { successful: number };
  research: {
    total_projects: number;
    new_projects: number;
    published_total: number;
    publication_requests: number;
    approved: number;
    rejected: number;
    pending_now: number;
  };
  support: { opened: number; resolved: number; open_now: number };
  daily: { new_users: DailyPoint[]; active_users: DailyPoint[]; new_projects: DailyPoint[] };
}

export interface InstitutionRow {
  id: string;
  name: string;
  students: number;
  lecturers: number;
  projects: number;
  new_projects: number;
  published: number;
  pending_requests: number;
  open_tickets: number;
  active_users: number;
}

export interface InstitutionsReport {
  range: { from: string; to: string };
  institutions: InstitutionRow[];
}

export interface DateRange {
  from: string;
  to: string;
}

const q = (r: DateRange) => `from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}`;

export const reportsApi = {
  usage: (r: DateRange) => api<UsageReport>(`/admin/reports/usage?${q(r)}`),
  institutions: (r: DateRange) => api<InstitutionsReport>(`/admin/reports/institutions?${q(r)}`),
  /** University admins: always their own university (the backend decides which). */
  myUniversity: (r: DateRange) => api<UsageReport>(`/institution/reports/usage?${q(r)}`),
};

/** YYYY-MM-DD in the browser's local time. */
export function isoDay(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function lastDays(days: number): DateRange {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (days - 1));
  return { from: isoDay(from), to: isoDay(to) };
}

/** University admins (not the super admin) get the "My university" area. */
export function canManageUniversity(user: User | null | undefined) {
  return (
    !!user &&
    user.role !== "super_admin" &&
    !!user.permissions?.includes("institution.manage") &&
    user.institution?.role === "admin"
  );
}
