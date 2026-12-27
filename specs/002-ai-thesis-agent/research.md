# Research: AI Thesis Agent

Decisions taken during planning. Each one names what was chosen, why, and what else was considered.
Everything here was checked against the current SORES code (main @ 156ae77).

## R1. Module boundary

- **Decision**: a new Django app `thesis` (backend) and new pages under `/thesis` (frontend). Existing
  apps are only called through small, named functions; the only edits outside `thesis` are listed
  in [plan.md](./plan.md) "Changes to existing code".
- **Rationale**: Constitution IV (preserve working behaviour) and the request ("independent module").
- **Alternatives**: extending `research` (already large: library, literature, papers) — rejected,
  it would mix a paid product into a free area and make access checks easy to miss.

## R2. How the $30 purchase is paid

- **Decision**: reuse the existing checkout and `billing.Payment`. Add to `Payment` a `product`
  field (`plan` default | `thesis_agent`) and a nullable `user` FK, and make `subscription` nullable
  only for `product = thesis_agent` (DB check constraint). `checkout.apply_result` dispatches: a paid
  `thesis_agent` payment calls `thesis.access.grant_from_payment(payment)`; plan payments keep the
  exact current path. New endpoints `thesis/checkout/*` start a payment with the server-side price
  (`THESIS_AGENT_PRICE`, default 30.00 USD).
- **Rationale**: one gateway integration, one webhook, one admin "approve bank transfer" screen, one
  payments report. WaafiPay rules already proven (amount verified against gateway, idempotent events).
- **Alternatives**:
  - A separate `ThesisPayment` model — rejected: duplicates webhook routing, refunds and the admin
    bank-transfer approval UI.
  - A $30 "Plan" with a subscription — rejected: plans are recurring and replace the user's plan;
    a user on Pro must keep Pro and also buy the agent.
- **Risk / task**: audit every `payment.subscription` use (admin payments list, reports, emails) so
  rows without a subscription render correctly; tests cover both products.

## R3. Access rule

- **Decision**: `thesis.access.has_access(user)` = active `ThesisAccess` row (purchase or grant)
  **or** role Super Admin. Enforced by a DRF permission class `HasThesisAccess` on every thesis
  endpoint (except the public "status/price" endpoint). Revoke sets `active=False`; theses stay
  readable (GET) but every write/generate returns 403 `thesis_access_required`.
- **Rationale**: FR-001–FR-006; independent of plans (`billing.entitlements` stays unchanged).
- **Alternatives**: a plan feature flag in `entitlements` — rejected, ties the purchase to plans.

## R4. Two-agent architecture (OpenAI writer, Gemini researcher)

- **Decision**:
  - **Research agent (Gemini)** — a LangGraph tool-calling loop. Gemini only (a) proposes search
    queries from the approved Chapter One, (b) calls tools `search_openalex`, `search_semantic_scholar`,
    `search_crossref`, `resolve_doi`, and (c) ranks the returned candidates by relevance with a reason.
    Tools return records with IDs; Gemini's final answer is a list of **IDs only**. The orchestrator
    keeps only IDs that a tool actually returned, re-reads their metadata from the registry, and
    stores them as `SourcePaper`. Gemini never writes a title, author, year or DOI that is stored.
  - **Writer agent (OpenAI)** — one call per section (structured JSON output) with: thesis settings,
    approved earlier chapters (summaries), decisions, the numbered paper list (ID, title, year,
    abstract/notes) and, for Chapter Four, computed results only. It may cite only `[n]`; unknown
    numbers are removed (same rule as `research/literature.py`).
  - **Handoff** — through the database, not chat: `SourcePaper` rows and `AnalysisResult` JSON are
    the only things passed from research/analysis to the writer.
  - **Fallbacks** — writer: OpenAI → Gemini (same prompts). Research: Gemini → deterministic
    keyword search (no AI) using the same tools. Verification never depends on an AI.
- **Rationale**: matches the requested split while making invented references impossible by
  construction (FR-015–FR-018).
- **Alternatives**: Gemini Google Search grounding (used by literature "Scholar" source) — kept off
  by default: needs Gemini billing and returns web pages, not registry records; may be enabled later
  as a candidate source that still must pass DOI verification.

## R5. Free academic sources

- **Decision**: OpenAlex (existing helper and key, `research/literature.search_openalex`), Crossref
  (existing `search_crossref`), and Semantic Scholar Graph API (new helper: `/graph/v1/paper/search`
  and `/paper/DOI:{doi}`, fields title,authors,year,venue,abstract,externalIds,openAccessPdf,url).
  Optional `SEMANTIC_SCHOLAR_API_KEY` raises the rate limit; without it requests are throttled to
  1 request/second with backoff. Full text: only `openAccessPdf` / OpenAlex `best_oa_location` PDFs,
  through the existing safe fetcher (`research/literature.pdf_text`: public HTTPS only, size and
  page limits, safe redirects).
- **Rationale**: free, no paid subscriptions (request); OA-only respects copyright (FR-017).
- **Alternatives**: Google Scholar scraping — rejected (terms of service, no API).

## R6. Workflow engine and background work

- **Decision**: a stage machine stored on `Thesis.stage` (server-enforced transitions) plus one
  `GenerationJob` per AI step, run in a background thread like literature runs (`run_pipeline`),
  with a per-thesis lock (`select_for_update` on the thesis + "one running job" check) and stale-job
  recovery after 15 minutes. Each job type is a small LangGraph graph (e.g. research:
  plan_queries → search → verify → rank → store; chapter: outline → sections → cite_check → save).
- **Rationale**: same pattern the team already runs in production; no new infrastructure.
- **Alternatives**: Celery + Redis — better for scale but adds two services to the Docker setup;
  noted as a later upgrade path (job model is queue-ready).

## R7. Statistics for Chapter Four

- **Decision**: compute in pure Python (`statistics` module + small, tested implementations of the
  chi-square, Student/Welch t and F distributions via the regularized incomplete gamma/beta
  functions): frequencies/percentages, mean/SD/median, cross-tabs with chi-square, independent
  t-test, one-way ANOVA, Pearson correlation, simple linear regression, Cronbach's alpha for Likert
  scales. Each test checks its minimum conditions (n, expected counts) and is skipped with a reason
  otherwise.
- **Rationale**: numpy/scipy/pandas ship native DLLs, which Windows Application Control blocks on
  the team's PCs (see specs/001 research.md); pure Python keeps tests runnable everywhere and
  results exactly reproducible.
- **Alternatives**: scipy on the server only — rejected, the team could not run the tests locally.

## R8. Charts and documents

- **Decision**:
  - Charts: data → SVG (web view) and → PNG via a small pure-Python PNG writer (`zlib` + `struct`)
    for bar/column and pie charts; labels and values are in the table and caption next to the chart.
  - DOCX: written with the standard library (zip of WordprocessingML parts), the same approach as
    `forms/xlsx.py`: styles (Heading 1–3, Normal, Caption), title page, TOC field, numbered
    headings, tables, images, page numbers, references with hanging indent, margins/font/spacing
    from thesis settings.
  - PDF: a print-ready HTML view of the same document (`/thesis/{id}/print`) with print CSS; the
    student saves it as PDF from the browser. Server-side PDF is a later upgrade.
- **Rationale**: no native dependencies (python-docx needs lxml; matplotlib/reportlab need native
  parts); DOCX is what universities usually require, and it stays editable.
- **Alternatives**: LibreOffice in Docker for DOCX→PDF — possible later, adds a large image.

## R9. Questionnaire via Form Builder

- **Decision**: the writer produces a questionnaire draft as JSON in the Forms builder document
  format; it is validated by `forms.schema.clean_document` and saved as a new `Form` in `draft`
  owned by the student, through a small new function `forms.services.create_draft_form(owner, doc)`
  (or the existing serializer path). The thesis stores the form id. Nothing is published.
- **Rationale**: reuses the builder, quotas and exports unchanged (FR-021).

## R10. Data input and privacy

- **Decision**: data comes from (a) the linked form's responses via the existing results/export
  code, or (b) an uploaded CSV/XLSX (max 10 MB, 20,000 rows, 200 columns) read with the existing
  stdlib readers in `forms/importer.py`. Files are stored privately (`MEDIA_ROOT/thesis/…`, owner
  only). Columns that look like identifiers (name, phone, email, ID) are flagged and excluded from
  analysis by default. AI services receive only computed aggregates and variable labels.
- **Rationale**: Constitution II and FR-022/FR-023.

## R11. Models, limits and cost control

- **Decision**: settings `THESIS_OPENAI_MODEL` (default = `OPENAI_MODEL`), `THESIS_GEMINI_MODEL`
  (default = `GEMINI_MODEL`), `THESIS_AGENT_PRICE`, `THESIS_MAX_ACTIVE`, `THESIS_JOBS_PER_DAY`
  (default 30), `THESIS_TOKEN_BUDGET` per thesis (default 2,000,000 tokens). Every job records
  input/output tokens and provider; an admin page shows usage and estimated cost per user.
  Prompt size is kept small by sending summaries of approved chapters rather than full text.
- **Rationale**: SC-008 (AI cost well below the $30 price) and FR-026.
- **Estimate**: a full thesis ≈ 40–60 AI calls and roughly 0.6–1.2 M tokens including regenerations;
  the exact cost depends on the chosen models' prices and is measured from recorded usage in Phase 2
  before launch.

## R12. Languages and academic integrity

- **Decision**: UI in en/so/ar (`thesis-text.ts`); the thesis content language is chosen per thesis.
  Every chapter page shows "AI draft — review and edit before submitting"; documents contain no
  claims about authorship.
- **Rationale**: Constitution V; student responsibility (spec Assumptions).
