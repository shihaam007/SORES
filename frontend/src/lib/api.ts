// Client for the Django REST API (/api/v1). JWTs are stored in localStorage (Phase 0).

import type { Locale } from "./i18n";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

const ACCESS = "sores.access";
const REFRESH = "sores.refresh";
/** localStorage keys of the session; other tabs watch them (see lib/auth.tsx). */
export const TOKEN_KEYS = [ACCESS, REFRESH];

// Sent as Accept-Language so the backend returns errors in the UI language.
let requestLocale: Locale = "en";
export function setRequestLocale(locale: Locale) {
  requestLocale = locale;
}

export type Role = "student" | "researcher" | "lecturer" | "inst_admin" | "super_admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  locale: Locale;
  date_joined: string;
  /** Ogolaanshaha backend-ka (UI qarin oo keliya; backend-ka ayaa go'aamiya). */
  permissions?: string[];
  institution?: { id: string; name: string; role: "admin" | "lecturer" | "student" } | null;
  phone?: string;
  organization?: string;
  research_interests?: string;
  bio?: string;
  /** What the person chose at sign-up; "lecturer" is a request until a university or admin grants the role. */
  signup_type?: "" | "student" | "researcher" | "lecturer" | "industry";
  /** Academic or Industry, chosen on /onboarding ("" before that). Separate from the role and the plan. */
  account_type?: "" | "academic" | "industry";
  /** False only for people who signed themselves up and have not finished /onboarding yet. */
  onboarding_completed?: boolean;
  /** Profile photo path under API_URL (public/avatars/…), or null. */
  avatar_url?: string | null;
  /** Their own (individual) plan; null until chosen. See lib/billing-api.ts. */
  subscription?: import("./billing-api").MySubscription | null;
  /** What their plan allows and what they have used (the server enforces it). */
  plan_usage?: import("./billing-api").PlanUsage;
  /** University admins: their university and its subscription (also while University Pro is locked). */
  university?: {
    id: string;
    name: string;
    status: import("./admin-org-api").InstitutionStatus;
    subscription_status: import("./admin-org-api").SubStatus | null;
    billing_period: "month" | "year" | null;
    trial_ends_at: string | null;
    current_period_end: string | null;
    /** University Pro is open right now (trial running or paid and not expired). */
    entitled: boolean;
  } | null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public data: unknown,
  ) {
    super(firstErrorMessage(data) ?? `Request failed (${status})`);
  }
}

function firstErrorMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const d = data as Record<string, unknown>;
  if (typeof d.detail === "string") return d.detail;
  for (const v of Object.values(d)) {
    if (Array.isArray(v) && typeof v[0] === "string") return v[0];
    if (typeof v === "string") return v;
  }
  return undefined;
}

export const tokens = {
  get access() {
    return typeof window === "undefined" ? null : localStorage.getItem(ACCESS);
  },
  get refresh() {
    return typeof window === "undefined" ? null : localStorage.getItem(REFRESH);
  },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS, access);
    if (refresh) localStorage.setItem(REFRESH, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  },
};

async function refreshAccess(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept-Language": requestLocale },
    body: JSON.stringify({ refresh }),
  });
  if (!res.ok) {
    // Only a refresh token the server rejects ends the session (not a 5xx while the backend restarts).
    if (res.status === 400 || res.status === 401) tokens.clear();
    return false;
  }
  const data = await res.json();
  tokens.set(data.access, data.refresh);
  return true;
}

/** Authenticated fetch with one token refresh on 401. Returns the raw Response. */
async function authFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  // FormData (file uploads) sets its own multipart Content-Type with the boundary.
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("Accept-Language")) headers.set("Accept-Language", requestLocale);
  const access = tokens.access;
  if (access) headers.set("Authorization", `Bearer ${access}`);

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });

  if (res.status === 401 && retry && tokens.refresh && (await refreshAccess())) {
    return authFetch(path, init, false);
  }
  return res;
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const res = await authFetch(path, init, retry);
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** Download a protected file (e.g. a research attachment) and save it under `filename`. */
export async function downloadFile(path: string, filename: string) {
  const res = await authFetch(path);
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A protected file as a Blob (e.g. a library PDF shown in the browser). */
export async function fetchBlob(path: string): Promise<Blob> {
  const res = await authFetch(path);
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return res.blob();
}

/** Text body of a protected export (CSV/JSON); `check` only confirms access and drops the body. */
export async function fetchText(path: string, check = false): Promise<string> {
  const res = await authFetch(path);
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  if (check) {
    await res.body?.cancel();
    return "";
  }
  return res.text();
}

/** Field errors from a DRF 400 response: { field: "first message" }. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.data || typeof err.data !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(err.data as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
    else if (Array.isArray(v) && typeof v[0] === "string") out[k] = v[0];
    else if (v && typeof v === "object") {
      const first = Object.values(v as Record<string, unknown>).flat()[0];
      if (typeof first === "string") out[k] = first;
    }
  }
  return out;
}
