// Joining a university (students and lecturers) and the institution admin's members and departments.
// Matches backend/institutions/affiliation_views.py and backend/institutions/scoped_views.py.
// The server decides everything (who can join, roles, limits); this file only calls it.

import { api } from "./api";
import type { Paginated } from "./admin-api";
import type { UniversityPlan } from "./university-api";

export type InstitutionKind = "university" | "organization";
export type MemberRole = "student" | "lecturer" | "member" | "admin";
export type MemberStatus = "pending" | "active" | "rejected" | "removed";

export interface Affiliation {
  id: string;
  institution: { id: string; name: string; kind: InstitutionKind };
  role: MemberRole | "researcher";
  status: MemberStatus;
  department: string | null;
  verified_email: string;
  note: string;
  decided_at: string | null;
  created_at: string;
}

export interface Member {
  id: string;
  user: { id: string; full_name: string; email: string };
  role: MemberRole;
  status: MemberStatus;
  department: { id: string; name: string } | null;
  verified_email: string;
  note: string;
  decided_at: string | null;
  created_at: string;
  /** Only in the answer that created a new account: shown once. */
  temporary_password?: string;
}

export interface Department {
  id: string;
  name: string;
  members_count: number;
  created_at: string;
}

export interface MyInstitution {
  id: string;
  name: string;
  kind: InstitutionKind;
  status: string;
  members_count: number;
  pending_count: number;
  member_limit: number | null;
}

const post = <T>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

function qs(p: Record<string, string | number | undefined>) {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== "") out.set(k, String(v));
  return out.toString();
}

export const affiliationApi = {
  get: () => api<{ affiliation: Affiliation | null; kind: string }>("/affiliation"),
  sendCode: (email: string) =>
    post<{ sent: boolean; institution: { id: string; name: string } }>("/affiliation/code", { email }),
  confirm: (email: string, code: string) =>
    post<{ affiliation: Affiliation | null; kind: string }>("/affiliation/confirm", { email, code }),
  withdraw: () => post<{ affiliation: Affiliation | null; kind: string }>("/affiliation/withdraw", {}),
};

export const membersApi = {
  institution: () => api<MyInstitution>("/institution"),
  list: (p: { status?: MemberStatus; role?: string; department?: string; search?: string; page?: number }) =>
    api<Paginated<Member>>(`/institution/members?${qs(p)}`),
  add: (body: { email: string; full_name?: string; role: MemberRole }) => post<Member>("/institution/members", body),
  update: (id: string, body: { role?: MemberRole; department?: string | null }) =>
    api<Member>(`/institution/members/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => api<null>(`/institution/members/${id}`, { method: "DELETE" }),
  approve: (id: string, body: { role?: MemberRole; department?: string | null }) =>
    post<Member>(`/institution/members/${id}/approve`, body),
  reject: (id: string, reason: string) => post<Member>(`/institution/members/${id}/reject`, { reason }),

  departments: () => api<Department[]>("/institution/departments"),
  addDepartment: (name: string) => post<Department>("/institution/departments", { name }),
  renameDepartment: (id: string, name: string) =>
    api<Department>(`/institution/departments/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  removeDepartment: (id: string) => api<null>(`/institution/departments/${id}`, { method: "DELETE" }),
};

/** Institution plans for onboarding (Free included), by kind. Prices come from the backend. */
export function institutionPlans(kind: InstitutionKind) {
  return api<{ plans: UniversityPlan[]; trial_days: number }>(
    `/public/institutions/plans?kind=${kind}&include_free=1`,
    {},
    false,
  );
}

/** Roles an institution admin can give, by kind (the server checks too). */
export function rolesFor(kind: InstitutionKind | undefined): MemberRole[] {
  return kind === "organization" ? ["member"] : ["student", "lecturer"];
}
