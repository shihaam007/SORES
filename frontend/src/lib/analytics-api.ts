// Website analytics: the tiny visit ping the app sends, and the Super Admin report. Matches backend/core/analytics.py.

import { api } from "./api";

export const SERVICES = ["assistant", "search", "forms", "scripts", "thesis", "saved", "research", "reviews", "library"] as const;
export type Service = (typeof SERVICES)[number];
export type AnalyticsRange = "7" | "30" | "all";

export interface ServiceStats {
  key: Service;
  visitors: number;
  users: number;
}

export interface WebsiteAnalytics {
  range: AnalyticsRange;
  from: string | null;
  total_accounts: number;
  tracking_since: string | null;
  services: ServiceStats[];
}

export interface ServiceUser {
  id: string;
  name: string;
  email: string;
  /** YYYY-MM-DD, or null when the service keeps no date for this use. */
  last_used: string | null;
  /** Times used, or null when it is not known (e.g. chat keeps only the days it was used). */
  count: number | null;
}

export interface ServiceUsers {
  service: Service;
  range: AnalyticsRange;
  count: number;
  users: ServiceUser[];
}

// The page each service lives on (the user sidebar links). "/dashboard" and "/chat" are the research assistant.
const PREFIXES: [string, Service][] = [
  ["/dashboard", "assistant"],
  ["/chat", "assistant"],
  ["/search", "search"],
  ["/forms", "forms"],
  ["/scripts", "scripts"],
  ["/thesis", "thesis"],
  ["/saved", "saved"],
  ["/research", "research"],
  ["/reviews", "reviews"],
  ["/library", "library"],
];

export function serviceOf(pathname: string): Service | null {
  const hit = PREFIXES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return hit ? hit[1] : null;
}

const sent = new Set<string>();

/** Fire and forget: never awaited, never throws, at most once per account, service and day per tab. */
export function trackVisit(userId: string, service: Service) {
  const key = `${userId}:${service}:${new Date().toDateString()}`;
  if (sent.has(key)) return;
  sent.add(key);
  api("/track/visit", { method: "POST", body: JSON.stringify({ service }), keepalive: true }).catch(() => {});
}

export const analyticsApi = {
  get: (range: AnalyticsRange) => api<WebsiteAnalytics>(`/admin/analytics?range=${range}`),
  users: (service: Service, range: AnalyticsRange) => api<ServiceUsers>(`/admin/analytics/users?service=${service}&range=${range}`),
};
