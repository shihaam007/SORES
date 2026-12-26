import { api, fetchBlob } from "./api";

/** Research Library: published research (backend research/library.py). Listing and reading the page are public. */
export type LibraryLanguage = "en" | "so" | "ar";
export type LibrarySort = "newest" | "oldest" | "title";

export interface LibraryItem {
  id: string;
  title: string;
  abstract: string;
  field: string;
  keywords: string[];
  language: LibraryLanguage;
  authors: string[];
  institution: string;
  published_at: string | null;
  file: { name: string; type: string } | null;
}

export interface LibraryPage {
  count: number;
  next: string | null;
  results: LibraryItem[];
}

export interface LibraryFacets {
  total: number;
  fields: { value: string; count: number }[];
  languages: { value: LibraryLanguage; count: number }[];
}

export interface LibraryQuery {
  q?: string;
  field?: string;
  language?: string;
  sort?: LibrarySort;
  page?: number;
}

export const libraryApi = {
  list(query: LibraryQuery) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") p.set(k, String(v));
    return api<LibraryPage>(`/public/library?${p}`);
  },
  facets: () => api<LibraryFacets>("/public/library/facets"),
  get: (id: string) => api<LibraryItem>(`/public/library/${id}`),
  /** The attached document (signed in only). */
  file: (id: string) => fetchBlob(`/research/library/${id}/file`),
  downloadPath: (id: string) => `/research/library/${id}/file?download=1`,
};

/** "12 Mar 2026" (Arabic: Arabic month names). */
export function formatDate(iso: string | null, locale: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(locale === "ar" ? "ar" : "en-GB", { year: "numeric", month: "short", day: "numeric" });
}
