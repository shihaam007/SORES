---

description: "Task list for the AI Thesis Agent"
---

# Tasks: AI Thesis Agent

**Input**: Design documents from `/specs/002-ai-thesis-agent/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/api.md](./contracts/api.md), [quickstart.md](./quickstart.md)

**Tests**: Included. The constitution (Principle III) requires tests for permissions, validation and
failure paths, and the spec's success criteria SC-001–SC-003 are verified by tests. All AI,
registry and gateway calls are mocked; tests run on SQLite (`DATABASE_URL=`).

**Organization**: Tasks are grouped by user story so each story can be built, tested and shipped
on its own branch.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1–US7 from spec.md)

## Path Conventions

Web app: `backend/thesis/…` (new Django app), `backend/billing/…` (small change),
`frontend/src/…`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the `thesis` app and its configuration.

- [X] T001 Create the Django app skeleton `backend/thesis/` (`__init__.py`, `apps.py`, `models.py`, `urls.py`, `views.py`, `serializers.py`, `admin_views.py`, `tests/__init__.py`, sub-packages `agents/`, `analysis/`, `documents/`) and add `thesis` to `INSTALLED_APPS` in `backend/config/settings.py`
- [X] T002 Add settings `THESIS_AGENT_PRICE` (30.00), `THESIS_AGENT_CURRENCY` (USD), `THESIS_MAX_ACTIVE` (3), `THESIS_JOBS_PER_DAY` (30), `THESIS_TOKEN_BUDGET` (2000000), `THESIS_OPENAI_MODEL`, `THESIS_GEMINI_MODEL`, `SEMANTIC_SCHOLAR_API_KEY` read from env in `backend/config/settings.py`, and document them (names only) in `backend/.env.example`
- [X] T003 Include `thesis.urls` under `api/v1/` in `backend/config/urls.py` and add DRF throttle scope `thesis_generate` (60/hour) in `backend/config/settings.py`
- [X] T004 [P] Create the frontend API client skeleton `frontend/src/lib/thesis-api.ts` and the text table `frontend/src/lib/thesis-text.ts` (en/so/ar, starting with nav label, locked card, price strings)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Access check, core thesis models, the job runner and the AI helpers that every story uses.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T005 Create model `ThesisAccess` in `backend/thesis/models.py` per data-model.md `ThesisAccess.user`, `ThesisAccess.source`, `ThesisAccess.active`, `ThesisAccess.payment`, `ThesisAccess.granted_by`, `ThesisAccess.revoked_by`, `ThesisAccess.granted_at`, `ThesisAccess.revoked_at`, `ThesisAccess.reason`
- [X] T006 Create models `Thesis`, `Chapter`, `ChapterVersion`, `Decision`, `GenerationJob` in `backend/thesis/models.py` per data-model.md `Thesis.owner`, `Thesis.title`, `Thesis.field`, `Thesis.level`, `Thesis.language`, `Thesis.university`, `Thesis.requirements`, `Thesis.guideline_file`, `Thesis.citation_style`, `Thesis.format`, `Thesis.details`, `Thesis.stage`, `Thesis.status`, `Thesis.form`, `Thesis.proposal_status`, `Thesis.tokens_used`; `Chapter.thesis`, `Chapter.number`, `Chapter.status`, `Chapter.current_version`, `Chapter.approved_version`, `Chapter.approved_at`; `ChapterVersion.chapter`, `ChapterVersion.number`, `ChapterVersion.sections`, `ChapterVersion.origin`, `ChapterVersion.instruction`, `ChapterVersion.job`, `ChapterVersion.summary`; `Decision.thesis`, `Decision.stage`, `Decision.kind`, `Decision.text`, `Decision.source`; `GenerationJob.thesis`, `GenerationJob.kind`, `GenerationJob.target`, `GenerationJob.status`, `GenerationJob.step`, `GenerationJob.progress`, `GenerationJob.provider`, `GenerationJob.input_tokens`, `GenerationJob.output_tokens`, `GenerationJob.error`, `GenerationJob.started_at`, `GenerationJob.finished_at` (unique `(thesis, number)` on Chapter; ChapterVersion immutable after save)
- [X] T007 Generate migration `backend/thesis/migrations/0001_initial.py` on SQLite and check it applies cleanly
- [X] T008 Implement `has_access(user)`, `is_read_only(user)`, `grant(user, actor, reason)`, `revoke(user, actor, reason)` with audit entries (`thesis.access.grant` / `thesis.access.revoke`) and the DRF permission `HasThesisAccess` (GET allowed when read-only; writes return 403 `thesis_read_only`; no access → 403 `thesis_access_required` with price) in `backend/thesis/access.py`
- [X] T009 Implement owner-scoped queryset helpers (other users get 404) in `backend/thesis/access.py`
- [X] T010 Implement the stage machine (allowed transitions and gate checks returning 409 `stage_locked` with `needs`) per data-model.md "Stage transitions" in `backend/thesis/stages.py`
- [X] T011 Implement the background job runner: create job with the per-thesis "one queued/running job" lock (409 `job_running`), thread start, progress updates, stale-after-15-minutes recovery, token accounting into `Thesis.tokens_used`, daily job limit and per-thesis token budget (429 `thesis_limit`) in `backend/thesis/jobs.py`
- [X] T012 Implement the shared AI client in `backend/thesis/agents/llm.py`: `write_json(system, user, max_tokens)` OpenAI → Gemini fallback reusing the HTTP helpers in `backend/research/literature.py`, returning text plus token usage; untrusted text (abstracts, guidelines) passed as quoted data
- [X] T013 [P] Tests for access rules, read-only behaviour and 404 isolation in `backend/thesis/tests/test_access.py`
- [X] T014 [P] Tests for every stage transition and gate in `backend/thesis/tests/test_stages.py`
- [X] T015 [P] Tests for the job lock, stale recovery, limits and token accounting (with a fake job) in `backend/thesis/tests/test_jobs.py`

**Checkpoint**: Foundation ready. User stories can now begin.

---

## Phase 3: User Story 1 - Unlock the Thesis Agent (Priority: P1) 🎯 MVP

**Goal**: Locked sidebar entry with $30, purchase through the existing checkout, Super Admin grant/revoke, enforced on the server.

**Independent Test**: As a new user every thesis endpoint returns `thesis_access_required`; after a mocked confirmed payment or an admin grant the agent opens; after revoke writes return `thesis_read_only`.

### Tests for User Story 1

- [X] T016 [P] [US1] Tests: `thesis_agent` payment confirmed by gateway/webhook/admin approval grants access exactly once; wrong amount does not; plan payments unchanged, in `backend/thesis/tests/test_checkout.py`
- [X] T017 [P] [US1] Tests: `GET thesis/access`, `POST thesis/checkout/pay`, admin grant/revoke/list endpoints × {anonymous, user, Super Admin}, in `backend/thesis/tests/test_access_api.py`

### Implementation for User Story 1

- [X] T018 [US1] Add `Payment.product` and `Payment.user`, make `Payment.subscription` nullable with check constraint, per data-model.md "Change to billing.Payment", in `backend/billing/models.py` plus migration `backend/billing/migrations/00XX_payment_product.py`
- [X] T019 [US1] Dispatch paid `thesis_agent` payments to `thesis.access.grant_from_payment` in `apply_result` in `backend/billing/checkout.py` (plan path unchanged)
- [X] T020 [US1] Audit and fix every use of `payment.subscription` (admin payments list, reports, emails, serializers) to handle rows without a subscription in `backend/billing/` (views, serializers, services)
- [X] T021 [US1] Implement `grant_from_payment(payment)` (idempotent, `source=purchase`, audit `thesis.access.purchase`) in `backend/thesis/access.py`
- [X] T022 [US1] Implement the $30 purchase (`pay`, `status`) reusing `billing.checkout` methods, `gateways.waafipay()`, references and reuse window; price from settings only, in `backend/thesis/checkout.py`
- [X] T023 [US1] Endpoints `GET thesis/access`, `POST thesis/checkout/pay`, `GET thesis/checkout/status/{payment_id}` in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [X] T024 [US1] Admin endpoints `GET/POST admin/thesis/access`, `POST admin/thesis/access/{user_id}/revoke` (Super Admin only) in `backend/thesis/admin_views.py`
- [X] T025 [P] [US1] Sidebar entry "AI Thesis Agent" with lock icon and price from `GET thesis/access` (hidden for admins) in `frontend/src/app/(app)/layout.tsx` and a `ThesisIcon`/`LockIcon` in `frontend/src/components/icons.tsx`
- [X] T026 [P] [US1] Locked page with description, price and "Pay $30" in `frontend/src/app/(app)/thesis/page.tsx` and `frontend/src/components/thesis/LockedCard.tsx`
- [X] T027 [US1] Checkout page reusing the existing payment-method components in `frontend/src/app/(app)/thesis/checkout/page.tsx`
- [X] T028 [P] [US1] Admin page `/admin/thesis` (list, search, grant with reason, revoke) in `frontend/src/app/(app)/admin/thesis/page.tsx` and admin nav link in `frontend/src/app/(app)/admin/layout.tsx`
- [X] T029 [P] [US1] "Thesis Agent access" card on the admin user page in `frontend/src/app/(app)/admin/users/` (user detail view)

**Checkpoint**: Access can be sold and granted; nothing else is reachable yet.

---

## Phase 4: User Story 2 - Start a thesis and approve Chapter One (Priority: P1) 🎯 MVP

**Goal**: Intake → Chapter One draft → edit/regenerate sections → approve; Chapter Two locked until then.

**Independent Test**: Create a thesis, generate Chapter One (mocked writer), edit one section, regenerate another, approve, and confirm `chapters/2/generate` returns 409 before approval.

### Tests for User Story 2

- [X] T030 [P] [US2] API tests for theses CRUD, chapter generate/edit/regenerate/approve, stale `base_version` 409, `THESIS_MAX_ACTIVE` limit, in `backend/thesis/tests/test_chapters_api.py`
- [X] T031 [P] [US2] Writer tests (section JSON parsing, fallback to Gemini, decisions in context, summary saved) in `backend/thesis/tests/test_writer.py`

### Implementation for User Story 2

- [X] T032 [US2] Thesis serializers (intake validation) per data-model.md `Thesis.title`, `Thesis.level`, `Thesis.language`, `Thesis.requirements`, `Thesis.citation_style`, `Thesis.format`, `Thesis.details`, and full-state serializer with "next allowed actions" in `backend/thesis/serializers.py`
- [X] T033 [US2] Chapter section definitions for Chapters 1–5 (keys, titles, guidance per level) in `backend/thesis/agents/outline.py`
- [X] T034 [US2] Writer agent: per-section prompts, context builder (settings, approved summaries, decisions), chapter and single-section generation, version creation with `ChapterVersion.origin` / `ChapterVersion.instruction`, summary generation, in `backend/thesis/agents/writer.py`
- [X] T035 [US2] Job kinds `chapter` and `section` wired to the writer in `backend/thesis/jobs.py`
- [X] T036 [US2] Endpoints `thesis/theses` (list/create starts Ch1 job), `thesis/theses/{id}` (get/patch/delete), `…/guideline` upload (PDF/DOCX ≤ 10 MB via `forms.files` checks, text read with `research/documents.py`), `…/decisions`, `…/chapters/{n}` get/put, `…/generate`, `…/sections/{key}/regenerate`, `…/approve`, `thesis/jobs/{job_id}` in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [X] T037 [US2] Approve logic: freeze `Chapter.approved_version`, advance stage, mark later chapters `outdated` on re-approval, in `backend/thesis/stages.py`
- [X] T038 [P] [US2] Intake page in `frontend/src/app/(app)/thesis/new/page.tsx`
- [X] T039 [P] [US2] Theses list (when unlocked) in `frontend/src/app/(app)/thesis/page.tsx`
- [X] T040 [US2] Workspace page with stage stepper and job progress in `frontend/src/app/(app)/thesis/[id]/page.tsx`, `frontend/src/components/thesis/Stepper.tsx`, `frontend/src/components/thesis/JobProgress.tsx`
- [X] T041 [US2] Chapter editor (sections, edit, regenerate with instruction, approve, "AI draft — review" notice) in `frontend/src/app/(app)/thesis/[id]/chapters/[n]/page.tsx`, `frontend/src/components/thesis/ChapterEditor.tsx`, `frontend/src/components/thesis/SectionCard.tsx`
- [X] T042 [US2] Thesis API calls and texts for intake/workspace/editor in `frontend/src/lib/thesis-api.ts` and `frontend/src/lib/thesis-text.ts`

**Checkpoint**: P1 + P2 = sellable MVP (Chapter One).

---

## Phase 5: User Story 3 - Literature review from real papers (Priority: P1)

**Goal**: Gemini research agent finds papers only through registries; every paper verified; Chapter Two cites only stored papers.

**Independent Test**: With mocked registries, run research, confirm only tool-returned IDs are stored, a Gemini-invented DOI is discarded, and every `[n]` in Chapter Two maps to an included paper.

### Tests for User Story 3

- [X] T043 [P] [US3] Source parser tests (OpenAlex, Semantic Scholar, Crossref, DOI resolve, OA PDF only) in `backend/thesis/tests/test_sources.py`
- [X] T044 [P] [US3] Research agent tests (invented IDs discarded, dedupe by DOI, fallback without AI, minimum 5 papers gate) in `backend/thesis/tests/test_research.py`
- [X] T045 [P] [US3] Integrity tests (unknown citations removed, reference list = cited papers, APA 7/Harvard/IEEE formatting) in `backend/thesis/tests/test_integrity.py`

### Implementation for User Story 3

- [X] T046 [US3] Create model `SourcePaper` per data-model.md `SourcePaper.thesis`, `SourcePaper.doi`, `SourcePaper.source`, `SourcePaper.source_id`, `SourcePaper.title`, `SourcePaper.authors`, `SourcePaper.year`, `SourcePaper.venue`, `SourcePaper.abstract`, `SourcePaper.url`, `SourcePaper.pdf_url`, `SourcePaper.is_open_access`, `SourcePaper.fulltext_excerpt`, `SourcePaper.relevance`, `SourcePaper.included`, `SourcePaper.added_by`, `SourcePaper.number` in `backend/thesis/models.py` plus migration
- [X] T047 [US3] Sources: reuse `search_openalex` / `search_crossref` from `backend/research/literature.py`, add Semantic Scholar search and DOI lookup (optional key, 1 req/s throttle, backoff), `resolve_doi`, OA full-text via `research.literature.pdf_text`, in `backend/thesis/agents/sources.py`
- [X] T048 [US3] Research agent (LangGraph: plan_queries → tool calls → verify → rank → store; Gemini returns IDs only; deterministic fallback) in `backend/thesis/agents/research.py`
- [X] T049 [US3] Integrity module: citation check and removal, reference formatting from metadata (APA 7 reuse of `research.literature.apa`, plus Harvard and IEEE) in `backend/thesis/agents/integrity.py`
- [X] T050 [US3] Chapter Two writer prompts using numbered included papers; job kind `research` in `backend/thesis/agents/writer.py` and `backend/thesis/jobs.py`
- [X] T051 [US3] Endpoints `…/research`, `…/papers` (list, add by DOI with verification, include/exclude) in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [X] T052 [P] [US3] Papers page (source badge, DOI/link, OA flag, include toggle, add DOI) in `frontend/src/app/(app)/thesis/[id]/papers/page.tsx` and `frontend/src/components/thesis/PaperList.tsx`
- [X] T053 [US3] Show citations as links to papers and the reference list in the chapter editor in `frontend/src/components/thesis/ChapterEditor.tsx`

**Checkpoint**: Chapters 1–2 work with verified references.

---

## Phase 6: User Story 4 - Methodology, questionnaire and proposal (Priority: P2)

**Goal**: Chapter Three, a draft SORES form from the method, and a proposal DOCX / print view.

**Independent Test**: Approve Chapters 1–2, generate and approve Chapter Three, create the questionnaire (draft, unpublished, in /forms), download the proposal DOCX and open the print view.

### Tests for User Story 4

- [X] T054 [P] [US4] Questionnaire tests (document passes `forms.schema.clean_document`, form is draft, owned by student, linked to thesis) in `backend/thesis/tests/test_questionnaire.py`
- [X] T055 [P] [US4] DOCX writer tests (valid zip parts, styles, headings, TOC field, tables, references, page numbers) in `backend/thesis/tests/test_documents.py`

### Implementation for User Story 4

- [X] T056 [US4] Chapter Three prompts (design, sampling with sample-size calculation recorded as a Decision, instruments, validity, ethics) in `backend/thesis/agents/writer.py`
- [X] T057 [US4] Questionnaire generation: writer returns a builder document; validate and create a draft Form through a helper `create_draft_form(owner, document)` in `backend/forms/services.py` (new, additive) and job kind `questionnaire` in `backend/thesis/jobs.py`; set `Thesis.form` per data-model.md `Thesis.form`
- [X] T058 [US4] Create model `ThesisDocument` per data-model.md `ThesisDocument.thesis`, `ThesisDocument.kind`, `ThesisDocument.format`, `ThesisDocument.file`, `ThesisDocument.versions` in `backend/thesis/models.py` plus migration
- [X] T059 [US4] Stdlib DOCX writer (styles from `Thesis.format`, title page, TOC field, numbered headings, tables, images, captions, page numbers, hanging-indent references) in `backend/thesis/documents/docx.py`
- [X] T060 [US4] Proposal assembly (Ch1–3 approved versions + references) and job kind `document` in `backend/thesis/documents/book.py` and `backend/thesis/jobs.py`
- [X] T061 [US4] Endpoints `…/questionnaire`, `…/documents` (create, download as attachment, owner only), `…/print`, and `proposal_status` update in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [X] T062 [P] [US4] Proposal and questionnaire actions in the workspace, link to the draft form in `frontend/src/app/(app)/thesis/[id]/page.tsx`
- [X] T063 [P] [US4] Print view with print CSS (Save as PDF) in `frontend/src/app/(app)/thesis/[id]/print/page.tsx`

**Checkpoint**: The student can submit a proposal to their university.

---

## Phase 7: User Story 5 - Analyse real data and write Chapter Four (Priority: P2)

**Goal**: Real data from the linked form or an upload, confirmed mapping, pure-Python statistics and charts, Chapter Four written from computed results only.

**Independent Test**: Upload the fixture dataset; computed tables equal the expected answer file; every number in the Chapter Four narrative exists in the tables; Chapter Four is refused without data.

### Tests for User Story 5

- [X] T064 [P] [US5] Statistics tests against known textbook values (descriptives, chi-square, t-test, ANOVA, Pearson, regression, Cronbach's alpha, skipped tests with reasons) in `backend/thesis/tests/test_stats.py` with fixtures in `backend/thesis/tests/fixtures/`
- [X] T065 [P] [US5] Data tests (CSV/XLSX reading, limits 10 MB / 20,000 rows / 200 columns, identifier detection, form responses as source) in `backend/thesis/tests/test_data.py`
- [X] T066 [P] [US5] Number-guard tests (narrative numbers not in results are fixed or removed; no Ch4 without confirmed dataset) in `backend/thesis/tests/test_integrity.py`

### Implementation for User Story 5

- [X] T067 [US5] Create models `Dataset` and `AnalysisResult` per data-model.md `Dataset.thesis`, `Dataset.origin`, `Dataset.file`, `Dataset.rows`, `Dataset.columns`, `Dataset.schema`, `Dataset.problems`, `Dataset.confirmed_at`; `AnalysisResult.dataset`, `AnalysisResult.tables`, `AnalysisResult.figures`, `AnalysisResult.tests`, `AnalysisResult.computed_at` in `backend/thesis/models.py` plus migration
- [X] T068 [US5] Data loading: upload (reuse `forms.importer` readers and `forms.files` checks, private storage), linked form responses (reuse `forms.results`), type/identifier detection, problems list, masked preview, in `backend/thesis/analysis/data.py`
- [X] T069 [US5] Statistics engine (pure Python, distributions via incomplete gamma/beta) in `backend/thesis/analysis/stats.py`
- [X] T070 [US5] Analysis plan executor: choose tests from Chapter Three decisions and variable roles, build tables/figures/tests JSON, in `backend/thesis/analysis/plan.py` and job kind `analysis` in `backend/thesis/jobs.py`
- [X] T071 [US5] Charts: SVG and pure-Python PNG (bar, column, pie) in `backend/thesis/analysis/charts.py`
- [X] T072 [US5] Chapter Four writer (receives only computed results and labels) plus number guard in `backend/thesis/agents/writer.py` and `backend/thesis/agents/integrity.py`
- [X] T073 [US5] Endpoints `…/datasets` (upload or from form), `…/datasets/{did}`, `…/mapping`, `…/analysis`, `…/figures/{fid}.(svg|png)` in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [X] T074 [US5] Data page (source choice, upload, problems, column role/label mapping, analysis preview tables and charts) in `frontend/src/app/(app)/thesis/[id]/data/page.tsx`, `frontend/src/components/thesis/DataMapper.tsx`, `frontend/src/components/thesis/AnalysisTables.tsx`

**Checkpoint**: Chapter Four is generated from real data only.

---

## Phase 8: User Story 7 - Continue later, history and versions (Priority: P2)

**Goal**: Version history, compare and restore; resume anywhere with everything intact.

**Independent Test**: Work to Chapter Two, sign in elsewhere, continue at the same stage; restore an older Chapter One version as a new draft while the approved version stays.

- [ ] T075 [P] [US7] Tests for versions list, restore (origin `restore`, approved unchanged), outdated flags, in `backend/thesis/tests/test_versions.py`
- [ ] T076 [US7] Endpoints `…/chapters/{n}/versions` and `…/versions/{v}/restore` in `backend/thesis/views.py` and `backend/thesis/urls.py`
- [ ] T077 [US7] Version list with side-by-side compare and restore in `frontend/src/components/thesis/VersionList.tsx` used by `frontend/src/app/(app)/thesis/[id]/chapters/[n]/page.tsx`
- [ ] T078 [US7] Workspace right panel: decisions log (add/delete), papers count, outdated warnings, "continue where you left off" in `frontend/src/app/(app)/thesis/[id]/page.tsx`

**Checkpoint**: Long-running theses are safe to leave and resume.

---

## Phase 9: User Story 6 - Chapter Five and the Thesis Book (Priority: P3)

**Goal**: Chapter Five from approved chapters, then the complete Thesis Book.

**Independent Test**: With five approved chapters, download the book DOCX and check order, numbering, lists of tables/figures, references and appendices; generation refused while any chapter is unapproved.

- [ ] T079 [P] [US6] Tests for the book gate and assembled structure (front matter, abstract, lists, chapters, references, appendices incl. questionnaire) in `backend/thesis/tests/test_book.py`
- [ ] T080 [US6] Chapter Five prompts (summary, conclusions, recommendations, further research; only from approved chapters) in `backend/thesis/agents/writer.py`
- [ ] T081 [US6] Abstract generation and full book assembly (title page, declaration/approval placeholders, TOC, list of tables, list of figures, chapters, references, appendices) in `backend/thesis/documents/book.py`
- [ ] T082 [US6] Book actions, missing-approval list and download in `frontend/src/app/(app)/thesis/[id]/page.tsx` and print view support for `kind=book` in `frontend/src/app/(app)/thesis/[id]/print/page.tsx`

**Checkpoint**: The full Thesis Book can be produced.

---

## Phase 10: Polish & Cross-Cutting Concerns

- [ ] T083 Admin usage and cost page (jobs, tokens, estimated cost per user and per thesis) — endpoint `admin/thesis/usage` in `backend/thesis/admin_views.py` and UI section in `frontend/src/app/(app)/admin/thesis/page.tsx`
- [ ] T084 [P] Complete en/so/ar texts and RTL checks for every thesis page in `frontend/src/lib/thesis-text.ts`
- [ ] T085 [P] 390 px mobile layout pass for all `/thesis` pages in `frontend/src/app/(app)/thesis/`
- [ ] T086 Full-flow integration test with mocked AI and registries (intake → book) in `backend/thesis/tests/test_flow.py`
- [ ] T087 Run full checks: backend tests (SQLite), `tsc`, `eslint`, `npm run build`; regression of billing and forms suites
- [ ] T088 Playwright smoke run of quickstart scenarios 1–9 against local servers (SQLite) and screenshots review
- [ ] T089 Measure AI cost on 3 real test theses (staging keys) and record results and model choices in `specs/002-ai-thesis-agent/implementation.md`
- [ ] T090 Record server steps (env vars `OPENAI_API_KEY`, `GEMINI_API_KEY`, `SEMANTIC_SCHOLAR_API_KEY`, `THESIS_*`; migrations) in `specs/002-ai-thesis-agent/implementation.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- Setup (Phase 1) → Foundational (Phase 2) → user stories.
- US1 (access) depends only on Foundational; every other story assumes access exists, but can be
  developed in parallel with US1 using an admin grant in tests.
- US2 → US3 → US4 → US5 → US6 follow the thesis stages (each needs the previous chapter flow).
- US7 depends on US2 only (versions exist from US2) and can run in parallel with US3–US5.
- Polish after the stories it covers.

### Story completion order

```text
Setup → Foundational → US1 ─┐
                       US2 ─┴→ US3 → US4 → US5 → US6
                       US2 ───→ US7 (parallel with US3–US5)
```

### Within Each User Story

- Tests first (they should fail), then models → services/agents → endpoints → frontend.
- Each story ends with all checks green before merge.

## Parallel Example: User Story 1

```text
T016 test_checkout.py   ║ T017 test_access_api.py
T025 sidebar            ║ T026 locked page ║ T028 admin page ║ T029 admin user card
```

## Parallel Example: User Story 3

```text
T043 test_sources.py ║ T044 test_research.py ║ T045 test_integrity.py
T052 papers page (after T051 endpoints are defined)
```

## Parallel Example: User Story 5

```text
T064 test_stats.py ║ T065 test_data.py ║ T066 number-guard tests
T069 stats.py ║ T071 charts.py (independent modules)
```

## Implementation Strategy

### MVP First (User Stories 1 + 2)

1. Phase 1 Setup and Phase 2 Foundational.
2. Phase 3 US1 → merge and deploy (locked entry, purchase, admin grant).
3. Phase 4 US2 → merge and deploy: students can buy and complete Chapter One.
4. Validate with quickstart scenarios 1–3.

### Incremental Delivery

US3 (Chapter Two) → US4 (proposal) → US5 (Chapter Four) → US7 (versions UI) → US6 (book) →
Polish; each is a branch, reviewed, merged and deployed on its own, following the constitution
workflow.
