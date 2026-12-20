// Typed client for research projects + publication reviews. Matches backend/research/views.py.

import type { Paginated } from "./admin-api";
import { api } from "./api";

export type ReqStatus =
  | "pending_supervisor"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "changes_requested"
  | "withdrawn";

export const REQ_STATUSES: ReqStatus[] = [
  "pending_supervisor",
  "pending_approval",
  "approved",
  "rejected",
  "changes_requested",
  "withdrawn",
];
export const OPEN_STATUSES: ReqStatus[] = ["pending_supervisor", "pending_approval"];

export interface Person {
  id: string;
  full_name: string;
  email: string;
}

export interface Project {
  id: string;
  title: string;
  abstract: string;
  field: string;
  keywords: string[];
  owner: Person;
  supervisor: Person | null;
  institution: { id: string; name: string } | null;
  visibility: "private" | "published";
  published_at: string | null;
  latest_request: {
    id: string;
    status: ReqStatus;
    created_at: string;
    decision_comment: string;
    supervisor_comment: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  project: { id: string; title: string; abstract: string; field: string; owner: Person; supervisor: Person | null };
  status: ReqStatus;
  note: string;
  requested_by: Person | null;
  institution: { id: string; name: string } | null;
  supervisor_by: Person | null;
  supervisor_at: string | null;
  supervisor_comment: string;
  decided_by: Person | null;
  decided_at: string | null;
  decision_comment: string;
  created_at: string;
}

export interface ProjectInput {
  title: string;
  abstract: string;
  field: string;
  keywords: string[];
  supervisor: string | null;
}

export type ProjectScope = "mine" | "supervising" | "institution" | "published" | "all";
export type ReviewAction = "endorse" | "request-changes" | "approve" | "reject";

type Params = Record<string, string | number | undefined>;

function qs(params: Params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.toString();
}

const send = <T>(method: string, path: string, body?: unknown) =>
  api<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const researchApi = {
  projects: (p: Params) => api<Paginated<Project>>(`/research/projects?${qs(p)}`),
  project: (id: string) => api<Project>(`/research/projects/${id}`),
  supervisors: () => api<Person[]>("/research/projects/supervisors"),
  create: (body: ProjectInput) => send<Project>("POST", "/research/projects", body),
  update: (id: string, body: Partial<ProjectInput>) => send<Project>("PATCH", `/research/projects/${id}`, body),
  remove: (id: string) => send<null>("DELETE", `/research/projects/${id}`),
  submit: (id: string, note: string) => send<Project>("POST", `/research/projects/${id}/submit`, { note }),
  withdraw: (id: string) => send<Project>("POST", `/research/projects/${id}/withdraw`, {}),
  unpublish: (id: string, comment: string) => send<Project>("POST", `/research/projects/${id}/unpublish`, { comment }),

  reviews: (p: Params) => api<Paginated<Review>>(`/research/reviews?${qs(p)}`),
  act: (id: string, action: ReviewAction, comment: string) =>
    send<Review>("POST", `/research/reviews/${id}/${action}`, { comment }),
};

/** Which review actions this user may take (the backend checks again). */
export function reviewActions(
  review: Review,
  me: { id: string; permissions?: string[] },
): ReviewAction[] {
  const perms = new Set(me.permissions ?? []);
  if (review.project.owner.id === me.id) return [];
  const isSupervisor = review.project.supervisor?.id === me.id && perms.has("research.supervise");
  const canDecide =
    perms.has("research.approve_any") ||
    (perms.has("research.approve_institution") && review.institution !== null);
  if (review.status === "pending_supervisor") {
    if (isSupervisor) return ["endorse", "request-changes"];
    if (perms.has("research.approve_any")) return ["request-changes", "reject"];
    return [];
  }
  if (review.status === "pending_approval" && canDecide) return ["approve", "request-changes", "reject"];
  return [];
}

export function canReview(permissions: string[] | undefined) {
  const p = new Set(permissions ?? []);
  return p.has("research.supervise") || p.has("research.approve_institution") || p.has("research.approve_any");
}
