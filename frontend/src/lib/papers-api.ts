import { api } from "@/lib/api";

/** One paper from the Search page (backend/research/papers.py, from OpenAlex). */
export interface Paper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  url: string;
  pdf_url: string;
  open_access: boolean;
  abstract: string;
  citations: number;
}

export type SearchMode = "semantic" | "keyword";

export interface PaperPage {
  count: number;
  page: number;
  per_page: number;
  mode: SearchMode;
  results: Paper[];
}

export interface PaperFilters {
  fromYear?: number;
  toYear?: number;
  openAccess?: boolean;
}

export function searchPapers(q: string, page: number, filters: PaperFilters, mode: SearchMode = "semantic") {
  const params = new URLSearchParams({ q, page: String(page), mode });
  if (filters.fromYear) params.set("from_year", String(filters.fromYear));
  if (filters.toYear) params.set("to_year", String(filters.toYear));
  if (filters.openAccess) params.set("open_access", "true");
  return api<PaperPage>(`/research/papers/search?${params}`);
}
