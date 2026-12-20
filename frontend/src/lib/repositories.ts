// Repositories API (/api/v1/repositories) — owner-scoped on the backend.

import { api } from "./api";

export const REPO_STATUSES = ["draft", "active", "archived"] as const;
export type RepoStatus = (typeof REPO_STATUSES)[number];

export interface Repository {
  id: string;
  name: string;
  description: string;
  status: RepoStatus;
  created_at: string;
  updated_at: string;
}

export type RepoStats = { total: number } & Record<RepoStatus, number>;

export type RepoInput = Pick<Repository, "name" | "description" | "status">;

export function listRepositories(params: { search?: string; status?: RepoStatus | "" } = {}) {
  const q = new URLSearchParams();
  if (params.search?.trim()) q.set("search", params.search.trim());
  if (params.status) q.set("status", params.status);
  const qs = q.toString();
  return api<Repository[]>(`/repositories${qs ? `?${qs}` : ""}`);
}

export const getRepository = (id: string) => api<Repository>(`/repositories/${encodeURIComponent(id)}`);
export const getRepoStats = () => api<RepoStats>("/repositories/stats");

export const createRepository = (data: RepoInput) =>
  api<Repository>("/repositories", { method: "POST", body: JSON.stringify(data) });

export const updateRepository = (id: string, data: Partial<RepoInput>) =>
  api<Repository>(`/repositories/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) });

export const deleteRepository = (id: string) =>
  api<null>(`/repositories/${encodeURIComponent(id)}`, { method: "DELETE" });

export function formatDate(iso: string, locale: string) {
  return new Date(iso).toLocaleDateString(locale === "so" ? "en-GB" : locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
