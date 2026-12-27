// Forms module: types and API calls (backend: backend/forms). Value shapes: backend/forms/answers.py.

import { API_URL, ApiError, api, downloadFile, fetchText, tokens } from "./api";

export type FormStatus = "draft" | "published" | "closed";
export type FormRole = "owner" | "editor" | "viewer";
export type QuestionType =
  | "short_text"
  | "paragraph"
  | "multiple_choice"
  | "checkboxes"
  | "dropdown"
  | "linear_scale"
  | "grid"
  | "date"
  | "time"
  | "file_upload"
  | "gps";

export const QUESTION_TYPES: QuestionType[] = [
  "short_text",
  "paragraph",
  "multiple_choice",
  "checkboxes",
  "dropdown",
  "linear_scale",
  "grid",
  "date",
  "time",
  "file_upload",
  "gps",
];
export const CHOICE_TYPES: QuestionType[] = ["multiple_choice", "checkboxes", "dropdown"];
export const ROUTABLE_TYPES: QuestionType[] = ["multiple_choice", "dropdown"];
/** Questions a visibility rule can look at (same list as backend/forms/schema.py). */
export const CONDITION_SOURCES: QuestionType[] = ["short_text", "paragraph", "multiple_choice", "checkboxes", "dropdown", "linear_scale", "date", "time"];
export const FILE_KINDS = ["document", "spreadsheet", "presentation", "pdf", "image"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export interface Item {
  id: string;
  label: string;
}

export interface QuestionOptions {
  choices?: Item[];
  min?: number;
  max?: number;
  min_label?: string;
  max_label?: string;
  rows?: Item[];
  columns?: Item[];
  multiple?: boolean;
  max_files?: number;
  max_size_mb?: number;
  types?: FileKind[];
}

export type ValidationKind = "email" | "url" | "number" | "length" | "regex";
export interface QuestionValidation {
  kind?: ValidationKind;
  min?: number;
  max?: number;
  integer?: boolean;
  pattern?: string;
  message?: string;
}

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  help_text: string;
  required: boolean;
  options: QuestionOptions;
  validation: QuestionValidation;
  logic: QuestionLogic;
}

export type ConditionOp = "equals" | "not_equals" | "includes";
/** Show the question only when an earlier question's answer matches (value: a choice id or text). */
export interface ShowIf {
  question: string;
  op: ConditionOp;
  value: string;
}
export interface QuestionLogic {
  routes?: Record<string, string>;
  show_if?: ShowIf;
}

export interface Section {
  id: string;
  title: string;
  description: string;
  /** "" = next section, "submit", or another section's id. */
  go_to: string;
  questions: Question[];
}

export type CollectEmails = "off" | "input" | "verified";

export interface FormSettings {
  closed_message: string;
  collect_emails: CollectEmails;
  require_sign_in: boolean;
  limit_one_response: boolean;
  allow_edit: boolean;
  confirmation_message: string;
  show_progress: boolean;
  shuffle_questions: boolean;
  public_link: boolean;
  theme: { accent: string; cover: CoverName };
}

/** Ready-made cover images drawn in the browser (see components/forms/covers.tsx); "" = none. */
export type CoverName = "" | "accent" | "waves" | "dots" | "lines" | "sunrise" | "hills" | "ocean" | "geo";

export interface Theme {
  accent: string;
  /** Empty when an uploaded banner is used instead. */
  cover: CoverName;
  banner_url: string | null;
  logo_url: string | null;
}

export interface FormSummaryRow {
  id: string;
  title: string;
  description: string;
  status: FormStatus;
  share_slug: string;
  role: FormRole;
  owner: { id: string; full_name: string };
  response_count: number;
  held_count: number;
  question_count: number;
  response_quota: number | null;
  updated_at: string;
  created_at: string;
}

export interface FormDetail extends Omit<FormSummaryRow, "question_count" | "owner"> {
  owner: { id: string; full_name: string; email: string };
  revision: number;
  settings: FormSettings;
  theme: Theme;
  sections: Section[];
  published_at: string | null;
}

export interface FileAnswer {
  id: string;
  name: string;
  size: number;
  url?: string;
}

/** A GPS question's answer: degrees, accuracy in metres, and when it was captured (ISO time). */
export interface GpsAnswer {
  lat: number;
  lng: number;
  accuracy?: number;
  captured_at?: string;
}

export type AnswerValue = string | number | string[] | Record<string, string | string[]> | FileAnswer[] | GpsAnswer | null;

export interface FormResponseRow {
  id: string;
  status: "valid" | "held";
  respondent_email: string;
  respondent: { id: string; full_name: string } | null;
  submitted_at: string;
  updated_at: string;
  answers: Record<string, AnswerValue>;
  /** The consent gate's answers; null for responses sent before the gate existed. */
  screening?: { consent?: "yes" | "no"; background?: "yes" | "no" } | null;
}

export interface Paged<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface QuestionSummary {
  question_id: string;
  type: QuestionType;
  label: string;
  answered: number;
  choices?: { id: string; label: string; count: number }[];
  average?: number | null;
  columns?: Item[];
  rows?: { id: string; label: string; counts: number[] }[];
  recent?: string[];
  /** Short text only: the most frequent answers (case and spacing ignored). */
  top?: { label: string; count: number }[];
  /** GPS only: the latest captured points. */
  points?: GpsAnswer[];
}

/** My form and monthly response limits (GET forms). null = no limit. */
export interface FormLimits {
  max_forms: number | null;
  owned: number;
  /** Valid responses per calendar month, across all my forms. */
  responses_per_month: number | null;
  responses_this_month: number;
}

export interface FormResults {
  total: number;
  held: number;
  /** The owner's monthly response limit (across all their forms); null = no limit. */
  quota: number | null;
  /** Valid responses the owner received this month, across all their forms. */
  month_used: number;
  /** Times the public link was opened (once per browser session; previews not counted). */
  views?: number;
  timeline: { date: string; count: number }[];
  questions: QuestionSummary[];
}

export interface Collaborator {
  id: string;
  role: "editor" | "viewer";
  user: { id: string; full_name: string; email: string };
}

const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });

// ------------------------------------------------------------------ owner / collaborator API

export const listForms = (params: { search?: string; status?: FormStatus | "" } = {}) => {
  const q = new URLSearchParams();
  if (params.search?.trim()) q.set("search", params.search.trim());
  if (params.status) q.set("status", params.status);
  return api<{ results: FormSummaryRow[]; limits: FormLimits }>(`/forms?${q}`);
};
export const createForm = (title?: string) => api<FormDetail>("/forms", json({ title }));
export const getForm = (id: string) => api<FormDetail>(`/forms/${id}`);
export const patchForm = (
  id: string,
  body: Partial<{
    title: string;
    description: string;
    status: FormStatus;
    settings: Partial<Omit<FormSettings, "theme"> & { theme: Partial<FormSettings["theme"]> }>;
  }>,
) => api<FormDetail>(`/forms/${id}`, json(body, "PATCH"));
export const deleteForm = (id: string) => api<null>(`/forms/${id}`, { method: "DELETE" });
export const saveContent = (id: string, doc: { revision: number; title: string; description: string; sections: Section[] }) =>
  api<FormDetail>(`/forms/${id}/content`, json(doc, "PUT"));
export const regenerateLink = (id: string) => api<FormDetail>(`/forms/${id}/link`, { method: "POST" });

export function uploadThemeImage(id: string, kind: "banner" | "logo", file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<FormDetail>(`/forms/${id}/theme/${kind}`, { method: "POST", body });
}
/** An AI header image from the form's title and description, saved as the banner (only on request). */
export const generateBanner = (id: string, hint = "") =>
  api<FormDetail>(`/forms/${id}/theme/banner/generate`, json({ hint }, "POST"));
export const removeThemeImage = (id: string, kind: "banner" | "logo") =>
  api<FormDetail>(`/forms/${id}/theme/${kind}`, { method: "DELETE" });

/** A question read from an imported file (backend/forms/importer.py); the builder gives it ids. */
export interface ImportDraft {
  type: QuestionType;
  label: string;
  help_text: string;
  required: boolean;
  choices: string[];
  validation: QuestionValidation;
  options: QuestionOptions;
}
export interface ImportResult {
  source: "pdf" | "docx" | "xlsx" | "xls" | "sheet" | "xlsform" | "txt";
  questions: ImportDraft[];
  warnings: string[];
  removed: { duplicates: number; empty: number };
}
/** Largest file the import accepts (same as the server). */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** Read a PDF / Excel / Word / CSV / TXT (or XLSForm) file into draft questions. Nothing is saved. */
export function importQuestions(id: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return api<ImportResult>(`/forms/${id}/import`, { method: "POST", body });
}

export const listCollaborators = (id: string) => api<{ results: Collaborator[] }>(`/forms/${id}/collaborators`);
export const addCollaborator = (id: string, email: string, role: Collaborator["role"]) =>
  api<Collaborator>(`/forms/${id}/collaborators`, json({ email, role }));
export const updateCollaborator = (id: string, cid: string, role: Collaborator["role"]) =>
  api<Collaborator>(`/forms/${id}/collaborators/${cid}`, json({ role }, "PATCH"));
export const removeCollaborator = (id: string, cid: string) =>
  api<null>(`/forms/${id}/collaborators/${cid}`, { method: "DELETE" });

export const getResults = (id: string) => api<FormResults>(`/forms/${id}/summary`);
export const listResponses = (id: string, page = 1, pageSize = 50) =>
  api<Paged<FormResponseRow>>(`/forms/${id}/responses?page=${page}&page_size=${pageSize}`);
export const deleteResponse = (id: string, rid: string) =>
  api<null>(`/forms/${id}/responses/${rid}`, { method: "DELETE" });
export const downloadAnswerFile = (url: string, name: string) => downloadFile(url, name);
const exportName = (title: string, ext: string) => `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "form"} - responses.${ext}`;
export const exportCsv = (id: string, title: string) => downloadFile(`/forms/${id}/export.csv`, exportName(title, "csv"));
export const exportXlsx = (id: string, title: string) => downloadFile(`/forms/${id}/export.xlsx`, exportName(title, "xlsx"));
/** SPSS-ready coded data (csv) or the codebook that explains its codes (json). */
export const exportSpss = (id: string, title: string, kind: "csv" | "codebook") =>
  downloadFile(`/forms/${id}/export.spss.${kind}`, exportName(title, kind === "csv" ? "coded.csv" : "codebook.json"));

/** Raw text of the same exports (for the Data Extract workbook); "excel" only checks the plan allows Excel. */
export const exportText = (id: string, kind: "csv" | "spss" | "codebook" | "excel") =>
  fetchText(
    kind === "csv" ? `/forms/${id}/export.csv` : kind === "excel" ? `/forms/${id}/export.xlsx` : `/forms/${id}/export.spss.${kind === "spss" ? "csv" : "codebook"}`,
    kind === "excel",
  );

/** Absolute URL of a theme image (served by the API without auth). */
export const assetUrl = (path: string | null) => (path ? `${API_URL}${path}` : null);
export const shareUrl = (slug: string) =>
  typeof window === "undefined" ? `/f/${slug}` : `${window.location.origin}/f/${slug}`;

// ------------------------------------------------------------------ public (respondent) API

export type PublicState = "open" | "closed" | "sign_in" | "responded";

export interface PublicForm {
  state: PublicState;
  title: string;
  theme: Theme;
  closed_message?: string;
  allow_edit?: boolean;
  description?: string;
  status?: FormStatus;
  preview?: boolean;
  signed_in_email?: string | null;
  settings?: Pick<
    FormSettings,
    "collect_emails" | "require_sign_in" | "limit_one_response" | "allow_edit" | "show_progress" | "shuffle_questions"
  >;
  sections?: Section[];
}

const RESPONDENT_KEY = "sores.forms.respondent";
const EDIT_KEY = (slug: string) => `sores.forms.edit.${slug}`;

/** Random per-browser token for "limit to 1 response" when the respondent is not signed in. */
export function respondentToken() {
  try {
    let t = localStorage.getItem(RESPONDENT_KEY);
    if (!t || !/^[A-Za-z0-9_-]{16,128}$/.test(t)) {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      t = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(RESPONDENT_KEY, t);
    }
    return t;
  } catch {
    return "";
  }
}

export const storedEditToken = (slug: string) => {
  try {
    return localStorage.getItem(EDIT_KEY(slug));
  } catch {
    return null;
  }
};
export const storeEditToken = (slug: string, token: string) => {
  try {
    localStorage.setItem(EDIT_KEY(slug), token);
  } catch {
    /* storage blocked: editing just won't be offered later */
  }
};

/** Public calls send the session when there is one; a dead session falls back to anonymous. */
async function publicApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = respondentToken();
  if (token) headers.set("X-Respondent-Token", token);
  const withHeaders = { ...init, headers };
  if (tokens.access) {
    try {
      return await api<T>(path, withHeaders);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401 && !tokens.access)) throw err;
    }
  }
  const plain = new Headers(headers);
  if (init.body && !(init.body instanceof FormData)) plain.set("Content-Type", "application/json");
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: plain });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export function getPublicForm(slug: string, opts: { preview?: boolean; edit?: string | null } = {}) {
  const q = new URLSearchParams();
  if (opts.preview) q.set("preview", "1");
  if (opts.edit) q.set("edit", opts.edit);
  return publicApi<PublicForm>(`/public/forms/${encodeURIComponent(slug)}${q.size ? `?${q}` : ""}`);
}

/** Count one opening of the public link per browser session. Never throws: the form loads either way. */
export function recordFormView(slug: string) {
  try {
    const key = `sores.forms.viewed.${slug}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    publicApi(`/public/forms/${encodeURIComponent(slug)}/view`, { method: "POST" }).catch(() => {});
  } catch {
    // storage blocked (private mode): skip counting
  }
}

export interface SubmitResult {
  id: string;
  confirmation_message: string;
  edit_token?: string;
}

/** The consent gate before the questions: agreed to take part, and background in the topic. */
export interface Screening {
  consent: "yes";
  background: "yes" | "no";
}

/**
 * Sent with a response: for one queued offline, its own id (so a retry is not saved twice) and when
 * it was filled; and the consent gate's answers.
 */
export interface OfflineMeta extends Partial<Screening> {
  client_id?: string;
  captured_at?: string;
}

/** answers: {question_id: value}; file questions: list of kept file ids (edits), new files in `files`. */
function submissionBody(answers: Record<string, unknown>, email: string, files: Record<string, File[]>, meta: OfflineMeta = {}) {
  const hasFiles = Object.values(files).some((f) => f.length);
  if (!hasFiles) return JSON.stringify({ answers, email, ...meta });
  const body = new FormData();
  body.append("answers", JSON.stringify(answers));
  body.append("email", email);
  for (const [k, v] of Object.entries(meta)) if (v) body.append(k, v);
  for (const [qid, list] of Object.entries(files)) for (const f of list) body.append(`file:${qid}`, f);
  return body;
}

export const submitResponse = (
  slug: string,
  answers: Record<string, unknown>,
  email: string,
  files: Record<string, File[]>,
  meta?: OfflineMeta,
) =>
  publicApi<SubmitResult>(`/public/forms/${encodeURIComponent(slug)}/responses`, {
    method: "POST",
    body: submissionBody(answers, email, files, meta),
  });

export const getEditableResponse = (slug: string, token: string) =>
  publicApi<{ email: string; answers: Record<string, AnswerValue>; submitted_at: string }>(
    `/public/forms/${encodeURIComponent(slug)}/responses/${encodeURIComponent(token)}`,
  );

export const updateResponse = (
  slug: string,
  token: string,
  answers: Record<string, unknown>,
  email: string,
  files: Record<string, File[]>,
) =>
  publicApi<SubmitResult>(`/public/forms/${encodeURIComponent(slug)}/responses/${encodeURIComponent(token)}`, {
    method: "PUT",
    body: submissionBody(answers, email, files),
  });
