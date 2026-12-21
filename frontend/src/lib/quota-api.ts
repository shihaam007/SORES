// Quota requests (Super Admin). The QuotaRequest model arrives with the `forms` app in Phase 1 (Form MVP);
// until then the page shows the live parts that already exist: the pending count from admin/overview
// and the default per-form response limit from admin/settings.

import { fetchOverview } from "./admin-api";
import { api } from "./api";

export type QuotaRequestStatus = "pending" | "approved" | "rejected";

/** Planned shape (TASKS.md: POST forms/{id}/quota-requests, PATCH admin/quota-requests/{id}). */
export interface QuotaRequest {
  id: string;
  form: { id: string; title: string };
  requested_by: { id: string; full_name: string; email: string };
  extra_responses: number;
  extra_collectors: number;
  purpose: string;
  status: QuotaRequestStatus;
  created_at: string;
}

interface SettingRow {
  key: string;
  value: unknown;
  default: unknown;
}

export interface QuotaSummary {
  /** Responses a form may collect before it switches to quota_reached (System Settings). */
  defaultQuota: number;
  /** Pending quota requests; stays 0 until the forms app exists. */
  pending: number;
}

/** Share of the quota at which the form owner is warned (TASKS.md: 80% ogeysiis). */
export const WARN_AT = 0.8;

export async function fetchQuotaSummary(): Promise<QuotaSummary> {
  const [settings, overview] = await Promise.all([
    api<{ settings: SettingRow[] }>("/admin/settings"),
    fetchOverview(),
  ]);
  const row = settings.settings.find((s) => s.key === "default_form_response_quota");
  return {
    defaultQuota: Number(row?.value ?? row?.default ?? 500),
    pending: overview.pending_approvals.quota_requests,
  };
}
