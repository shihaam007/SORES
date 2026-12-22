// Super Admin → Forms. Matches backend/forms/admin_views.py.

import { qs, type Params } from "./admin-org-api";
import { api, downloadFile } from "./api";

export type FormStatus = "draft" | "published" | "closed";
export type FormIssue = "limit_reached" | "near_limit" | "held" | "no_questions" | "owner_inactive" | "over_form_limit";
export type FormHealth = FormIssue | "issues" | "ok";

export interface AdminFormRow {
  id: string;
  title: string;
  status: FormStatus;
  /** Public link id: /f/{share_slug}. */
  share_slug: string;
  owner: { id: string; name: string; email: string; status: string; segment: "academic" | "industry" };
  plan: string | null;
  questions: number;
  responses: number;
  held: number;
  /** The owner's monthly limit of valid responses, across all their forms (null = no limit). */
  quota: number | null;
  /** Valid responses the owner collected this month, across all their forms. */
  month_used: number;
  owner_forms: number;
  max_forms: number | null;
  issues: FormIssue[];
  last_response_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminFormsSummary {
  forms: number;
  published: number;
  draft: number;
  closed: number;
  responses: number;
  held: number;
  limit_reached: number;
  near_limit: number;
  with_issues: number;
  owners: number;
}

export interface AdminFormDetail extends AdminFormRow {
  description: string;
  settings: { collect_emails: string; limit_one_response: boolean; require_sign_in: boolean; public_link: boolean };
  sections: number;
  collaborators: { name: string; email: string; role: string }[];
  question_list: { label: string; type: string; required: boolean }[];
  responses_by_day: { date: string; count: number }[];
  files: number;
}

const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });

/** Opens the form exactly as people see it, whatever its state (read-only preview, nothing can be sent). */
export const previewUrl = (slug: string) => `/f/${slug}?preview=1`;

export const adminFormsApi = {
  list: (p: Params) => api<{ count: number; results: AdminFormRow[]; summary: AdminFormsSummary }>(`/admin/forms?${qs(p)}`),
  detail: (id: string) => api<AdminFormDetail>(`/admin/forms/${id}`),
  close: (id: string, reason: string) => post<AdminFormRow>(`/admin/forms/${id}/close`, { reason }),
  reopen: (id: string) => post<AdminFormRow>(`/admin/forms/${id}/reopen`),
  releaseHeld: (id: string) => post<{ released: number; form: AdminFormRow }>(`/admin/forms/${id}/release-held`),
  remove: (id: string, reason: string) => api<null>(`/admin/forms/${id}`, { method: "DELETE", body: JSON.stringify({ reason }) }),
  exportCsv: (id: string, title: string) =>
    downloadFile(`/admin/forms/${id}/export.csv`, `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "form"} - responses.csv`),
};
