import { api, downloadFile, fetchBlob } from "./api";
import type { CheckoutMethod, CheckoutMethodState, CheckoutPayment, PayResult } from "./billing-api";

/** AI Thesis Agent (backend thesis/, specs/002-ai-thesis-agent). The server checks access on every call. */
export interface ThesisAccessState {
  has_access: boolean;
  /** Access was removed: theses can be read, not changed. */
  read_only: boolean;
  source: "" | "purchase" | "grant" | "staff";
  price: string;
  currency: string;
}

export interface ThesisCheckout {
  product: "thesis_agent";
  price: string;
  currency: string;
  access: ThesisAccessState;
  methods: CheckoutMethodState[];
  payment_instructions: string;
  latest_payment: CheckoutPayment | null;
}

export interface ThesisPaymentStatus {
  payment: CheckoutPayment;
  access: ThesisAccessState;
}

export interface AdminPerson {
  id: string;
  email: string;
  full_name: string;
}

export interface AdminThesisAccess {
  user: AdminPerson;
  source: "purchase" | "grant";
  active: boolean;
  payment: string | null;
  granted_by: AdminPerson | null;
  granted_at: string | null;
  revoked_by: AdminPerson | null;
  revoked_at: string | null;
  reason: string;
  theses: number;
}

export interface AdminThesisAccessPage {
  count: number;
  next: string | null;
  previous: string | null;
  results: AdminThesisAccess[];
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const thesisApi = {
  access: () => api<ThesisAccessState>("/thesis/access"),
  checkout: () => api<ThesisCheckout>("/thesis/checkout"),
  pay: (body: { method: CheckoutMethod; phone?: string; reference?: string }) =>
    api<PayResult>("/thesis/checkout/pay", json(body)),
  paymentStatus: (id: string) => api<ThesisPaymentStatus>(`/thesis/checkout/status/${id}`),
  paymentByReference: (ref: string) => api<ThesisPaymentStatus>(`/thesis/checkout/payments/${encodeURIComponent(ref)}`),
};

export const thesisAdminApi = {
  list(query: { q?: string; source?: string; active?: string; page?: number }) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") p.set(k, String(v));
    return api<AdminThesisAccessPage>(`/admin/thesis/access?${p}`);
  },
  user: (userId: string) => api<{ has_access: boolean; access: AdminThesisAccess | null }>(`/admin/thesis/access/${userId}`),
  grant: (userId: string, reason: string) => api<AdminThesisAccess>("/admin/thesis/access", json({ user_id: userId, reason })),
  revoke: (userId: string, reason: string) => api<AdminThesisAccess>(`/admin/thesis/access/${userId}/revoke`, json({ reason })),
  usage: (days: number) => api<ThesisUsage>(`/admin/thesis/usage?days=${days}`),
};

/** Tokens and estimated cost (USD; null when the price is not set) for a group of AI steps. */
export interface UsageNumbers {
  jobs: number;
  failed: number;
  input_tokens: number;
  output_tokens: number;
  cost: number | null;
  priced: boolean;
}

export interface ThesisUsage {
  days: number;
  priced: boolean;
  prices: Record<string, { input: number; output: number }>;
  models: { writer: string; researcher: string };
  total: UsageNumbers;
  providers: (UsageNumbers & { provider: string })[];
  kinds: (UsageNumbers & { kind: string })[];
  users: (UsageNumbers & { user: { id: string; email: string; full_name: string } | null; theses: number })[];
  theses: (UsageNumbers & { id: string; title: string; stage: string; owner: { id: string; email: string; full_name: string } | null; tokens_used: number })[];
}

/** Event the sidebar listens to, so the lock disappears right after a purchase or grant. */
export const THESIS_ACCESS_EVENT = "sores:thesis-access";

// ------------------------------------------------------------------ workspace (US2)
export type ThesisStage =
  | "intake" | "ch1" | "research" | "ch2" | "ch3" | "proposal" | "data" | "ch4" | "ch5" | "book" | "complete";
export type ThesisLevel = "diploma" | "bachelor" | "master" | "phd";
export type ThesisLanguage = "en" | "so" | "ar";
export type ChapterStatus = "locked" | "generating" | "draft" | "approved" | "outdated";

export interface ThesisJob {
  id: string;
  kind: string;
  target: { chapter?: number; section?: string; instruction?: string; kind?: string; form_id?: string; document_id?: string };
  status: "queued" | "running" | "done" | "failed";
  step: string;
  progress: number;
  provider: string;
  error: string;
  created_at: string;
  finished_at: string | null;
}

export interface ThesisInput {
  title: string;
  field?: string;
  level: ThesisLevel;
  language: ThesisLanguage;
  university?: string;
  requirements?: string;
  citation_style?: "apa7" | "harvard" | "ieee";
  format?: Record<string, string | number | boolean>;
  details?: Record<string, string>;
}

export interface ThesisRow {
  id: string;
  title: string;
  stage: ThesisStage;
  status: "active" | "completed" | "archived";
  level: ThesisLevel;
  language: ThesisLanguage;
  updated_at: string;
  approved_chapters: number;
}

export interface ChapterBrief {
  number: number;
  status: ChapterStatus;
  current_version: number | null;
  approved_version: number | null;
  approved_at: string | null;
  versions: number;
  title: string;
}

export interface ThesisDetail extends Required<Omit<ThesisInput, "format" | "details">> {
  id: string;
  format: Record<string, string | number | boolean>;
  details: Record<string, string>;
  status: ThesisRow["status"];
  proposal_status: ProposalStatus;
  stage: ThesisStage;
  created_at: string;
  updated_at: string;
  has_guideline: boolean;
  guideline_chars: number;
  tokens_used: number;
  papers: { total: number; included: number; min: number };
  chapters: ChapterBrief[];
  job: ThesisJob | null;
  last_job: ThesisJob | null;
  form: { id: string; title: string; status: "draft" | "published" | "closed"; responses: number } | null;
  documents: ThesisDocument[];
  data: { datasets: number; confirmed: boolean; latest: ThesisDataset | null };
  next_actions: string[];
  read_only: boolean;
}

export type ProposalStatus = "not_submitted" | "submitted" | "approved" | "changes_requested";

export interface ThesisDocument {
  id: string;
  kind: "proposal" | "book";
  format: string;
  versions: Record<string, string>;
  size: number;
  created_at: string;
}

/** A run of text in the assembled document: [text, {bold?, italic?, mark?}]. */
export type PrintRun = [string, { bold?: boolean; italic?: boolean; mark?: boolean }];
export type PrintBlock =
  | { type: "p"; runs: PrintRun[] }
  | { type: "li"; ordered: boolean; n: number; level?: number; runs: PrintRun[] }
  | { type: "table"; label?: string; title: string; columns: string[]; rows: string[][]; note?: string }
  | { type: "figure"; id: string; label: string; title: string };

/** A front-matter page of the book (declaration, approval): text and lines to sign. */
export interface PrintPage {
  title: string;
  runs: PrintRun[];
  lines?: string[];
}

export interface PrintList {
  title: string;
  items: { label: string; title: string }[];
}

export interface PrintDocument {
  kind: "proposal" | "book";
  title: string;
  front: string[];
  format: Record<string, string | number | boolean>;
  language: ThesisLanguage;
  toc_title: string;
  citation_style: string;
  chapters: { number: number; label: string; title: string; sections: { number: string; title: string; blocks: PrintBlock[] }[] }[];
  references: { title: string; items: string[] };
  versions: Record<string, string>;
  /** The book only (kind=book). */
  declaration?: PrintPage;
  approval?: PrintPage;
  abstract?: PrintPage;
  lists?: { tables: PrintList; figures: PrintList };
  appendices?: { label: string; title: string; blocks: PrintBlock[] }[];
}

export interface ChapterSection {
  key: string;
  title: string;
  body_markdown: string;
  citations: number[];
  /** Chapter Four: ids of computed tables and charts shown after the text. */
  tables?: string[];
  figures?: string[];
}

export interface ChapterVersionData {
  id: string;
  number: number;
  origin: "ai" | "edit" | "restore" | "regenerate_section";
  instruction: string;
  created_at: string;
  sections?: ChapterSection[];
  summary?: string;
}

/** A row of the version list (and, opened, the whole version). */
export interface ChapterVersionItem extends ChapterVersionData {
  is_current: boolean;
  is_approved: boolean;
  words?: number;
}

export interface ChapterData extends ChapterBrief {
  outline: { key: string; title: string }[];
  current: ChapterVersionData | null;
  approved: ChapterVersionData | null;
  job: ThesisJob | null;
  last_job: ThesisJob | null;
  can_write: { ok: boolean; needs: string | null };
  read_only: boolean;
  cited: Record<string, { title: string; year: number | null; authors: string[]; url: string; doi: string }>;
  references: { number: number; text: string }[];
  citation_style: "apa7" | "harvard" | "ieee";
  analysis: { tables: Record<string, AnalysisTable>; figures: Record<string, AnalysisFigure> } | null;
}

export type ColumnRole = "variable" | "independent" | "dependent" | "identifier" | "ignore";

export interface DatasetColumn {
  index: number;
  name: string;
  type: "number" | "category" | "text" | "empty";
  role: ColumnRole;
  label: string;
  blanks: number;
  distinct: number;
  likert?: boolean;
}

export interface ThesisDataset {
  id: string;
  origin: "form" | "upload";
  name: string;
  rows: number;
  columns: number;
  schema: DatasetColumn[];
  problems: { code: string; column: string; message: string }[];
  confirmed_at: string | null;
  analysed: boolean;
  created_at: string;
  preview?: string[][];
}

export interface AnalysisTable {
  id: string;
  label: string;
  title: string;
  columns: string[];
  rows: string[][];
  note: string;
  kind: string;
}

export interface AnalysisFigure {
  id: string;
  label: string;
  title: string;
  kind: "bar" | "pie";
  table: string;
  series: { label: string; value: number; percent: number }[];
}

export interface ThesisAnalysis {
  dataset: string;
  computed_at: string;
  tables: AnalysisTable[];
  figures: AnalysisFigure[];
  tests: { name: string; skipped_reason: string; result: string }[];
}

export interface ThesisPaper {
  id: string;
  number: number;
  doi: string;
  source: "openalex" | "semantic_scholar" | "crossref";
  source_id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  abstract: string;
  url: string;
  pdf_url: string;
  is_open_access: boolean;
  has_fulltext: boolean;
  relevance: number;
  reason: string;
  included: boolean;
  added_by: "agent" | "student_doi";
  reference: string;
}

export interface ThesisPapers {
  papers: ThesisPaper[];
  total: number;
  included: number;
  min: number;
  job: ThesisJob | null;
  last_job: ThesisJob | null;
  can_research: boolean;
  stage: ThesisStage;
  read_only: boolean;
}

export interface ThesisDecision {
  id: string;
  stage: ThesisStage;
  kind: "choice" | "instruction" | "note";
  text: string;
  source: "student" | "agent";
  /** Agent notes: a code and its values, shown in the reader's language (text is the English fallback). */
  code?: string;
  args?: Record<string, string | number>;
  created_at: string;
}

const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const T = (id: string) => `/thesis/theses/${id}`;

export const thesisWorkApi = {
  list: () => api<ThesisRow[]>("/thesis/theses"),
  create: (body: ThesisInput) => api<ThesisDetail>("/thesis/theses", json(body)),
  get: (id: string) => api<ThesisDetail>(T(id)),
  update: (id: string, body: Partial<ThesisInput> & { status?: ThesisRow["status"]; proposal_status?: ProposalStatus }) =>
    api<ThesisDetail>(T(id), send("PATCH", body)),
  remove: (id: string) => api<null>(T(id), { method: "DELETE" }),
  uploadGuideline(id: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    return api<ThesisDetail>(`${T(id)}/guideline`, { method: "POST", body: fd });
  },
  removeGuideline: (id: string) => api<ThesisDetail>(`${T(id)}/guideline`, { method: "DELETE" }),
  decisions: (id: string) => api<ThesisDecision[]>(`${T(id)}/decisions`),
  addDecision: (id: string, text: string, kind: ThesisDecision["kind"] = "note") =>
    api<ThesisDecision>(`${T(id)}/decisions`, json({ text, kind })),
  removeDecision: (id: string, did: string) => api<null>(`${T(id)}/decisions/${did}`, { method: "DELETE" }),
  chapter: (id: string, n: number) => api<ChapterData>(`${T(id)}/chapters/${n}`),
  saveChapter: (id: string, n: number, baseVersion: number, sections: { key: string; body_markdown: string }[]) =>
    api<ChapterData>(`${T(id)}/chapters/${n}`, send("PUT", { base_version: baseVersion, sections })),
  generate: (id: string, n: number, instruction = "") =>
    api<{ job: ThesisJob }>(`${T(id)}/chapters/${n}/generate`, json({ instruction })),
  regenerateSection: (id: string, n: number, key: string, instruction = "") =>
    api<{ job: ThesisJob }>(`${T(id)}/chapters/${n}/sections/${key}/regenerate`, json({ instruction })),
  versions: (id: string, n: number) => api<ChapterVersionItem[]>(`${T(id)}/chapters/${n}/versions`),
  version: (id: string, n: number, v: number) => api<ChapterVersionItem>(`${T(id)}/chapters/${n}/versions/${v}`),
  restoreVersion: (id: string, n: number, v: number) =>
    api<ChapterData>(`${T(id)}/chapters/${n}/versions/${v}/restore`, { method: "POST" }),
  approve: (id: string, n: number, version: number) =>
    api<{ thesis: ThesisDetail; chapter: ChapterData }>(`${T(id)}/chapters/${n}/approve`, json({ version })),
  job: (jobId: string) => api<ThesisJob>(`/thesis/jobs/${jobId}`),
  research: (id: string, extraKeywords = "") =>
    api<{ job: ThesisJob }>(`${T(id)}/research`, json({ extra_keywords: extraKeywords })),
  papers: (id: string) => api<ThesisPapers>(`${T(id)}/papers`),
  addPaper: (id: string, doi: string) => api<ThesisPaper>(`${T(id)}/papers`, json({ doi })),
  setIncluded: (id: string, pid: string, included: boolean) =>
    api<ThesisPaper>(`${T(id)}/papers/${pid}`, send("PATCH", { included })),
  questionnaire: (id: string) => api<{ job: ThesisJob }>(`${T(id)}/questionnaire`, { method: "POST" }),
  buildDocument: (id: string, kind: ThesisDocument["kind"]) => api<{ job: ThesisJob }>(`${T(id)}/documents`, json({ kind })),
  downloadDocument: (id: string, doc: ThesisDocument, filename: string) => downloadFile(`${T(id)}/documents/${doc.id}`, filename),
  print: (id: string, kind: ThesisDocument["kind"]) => api<PrintDocument>(`${T(id)}/print?kind=${kind}`),
  datasets: (id: string) => api<ThesisDataset[]>(`${T(id)}/datasets`),
  dataset: (id: string, did: string) => api<ThesisDataset>(`${T(id)}/datasets/${did}`),
  uploadData(id: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    return api<ThesisDataset>(`${T(id)}/datasets`, { method: "POST", body: fd });
  },
  dataFromForm: (id: string) => api<ThesisDataset>(`${T(id)}/datasets`, json({ from_form: true })),
  removeDataset: (id: string, did: string) => api<null>(`${T(id)}/datasets/${did}`, { method: "DELETE" }),
  confirmMapping: (id: string, did: string, columns: { index: number; role: ColumnRole; label: string }[]) =>
    api<{ job: ThesisJob }>(`${T(id)}/datasets/${did}/mapping`, send("PUT", { columns })),
  analysis: (id: string) => api<{ analysis: ThesisAnalysis | null }>(`${T(id)}/analysis`),
  figure: (id: string, fid: string) => fetchBlob(`${T(id)}/figures/${fid}.svg`),
};
