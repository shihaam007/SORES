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

/** POST, so a file's passage never ends up in a URL (or a server log). */
export function searchPapers(q: string, page: number, filters: PaperFilters, mode: SearchMode = "semantic") {
  return api<PaperPage>("/research/papers/search", {
    method: "POST",
    body: JSON.stringify({
      q,
      page,
      mode,
      open_access: !!filters.openAccess,
      ...(filters.fromYear ? { from_year: filters.fromYear } : {}),
      ...(filters.toYear ? { to_year: filters.toYear } : {}),
    }),
  });
}

/** What the server read from an uploaded file (backend/research/documents.py); the file is not kept. */
export interface FileSubject {
  name: string;
  title: string;
  /** Title and abstract (at most 1,400 characters): the only text sent to OpenAlex. */
  query: string;
  /** The uploaded paper itself, when OpenAlex knows it. */
  paper: Paper | null;
}

export const FILE_ACCEPT = ".pdf,.docx,.pptx,.xlsx,.xls,.odt,.rtf,.txt,.md,.csv,.tsv";
export const FILE_MAX_MB = 15;

export function readPaperFile(file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<FileSubject>("/research/papers/from-file", { method: "POST", body });
}
