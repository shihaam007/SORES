# Implementation record: AI Thesis Agent

## Run 1 — Setup, Foundational, US1 (T001–T029) · 2026-12-27

**Status**: ✅ T001–T029 done. Next: US2 (T030–T042, workspace and Chapter One).

### What was built

- **`backend/thesis/`** (new app): models `ThesisAccess`, `Thesis`, `Chapter`, `ChapterVersion`
  (immutable), `Decision`, `GenerationJob`; `access.py` (has_access, read-only, grant, revoke,
  grant_from_payment, `HasThesisAccess`, owner-only lookups); `stages.py` (stage machine and gates);
  `jobs.py` (background steps: one per thesis, stale recovery, daily and token limits, token
  accounting); `agents/llm.py` (OpenAI writer → Gemini fallback, Gemini researcher → OpenAI fallback,
  untrusted text quoted as data); `checkout.py` ($30 purchase); views, admin views, URLs.
- **`backend/billing/`** (small, additive): `Payment.product` (`plan` | `thesis_agent`),
  `Payment.user`, nullable `Payment.subscription` with a check constraint; `billing/products.py`
  dispatches paid product payments; `apply_result`, admin approve/reject/status, the payments
  serializer and the gateway return page handle product payments. Plan payments follow the same
  code path as before (all 98 billing tests unchanged and green).
- **Frontend**: sidebar entry "AI Thesis Agent" with lock and price; `/thesis` (locked page,
  read-only notice, unlocked state); `/thesis/checkout` (methods, wallet phone, bank/USSD reference,
  return-from-gateway polling); `/admin/thesis` (list, filters, grant by user ID, revoke); an
  "AI Thesis Agent" action in Admin → Users opening the grant/revoke dialog; texts in en/so/ar.

### Deviations from tasks.md

- T029: SORES has no per-user admin page, so the "access card" is a dialog opened from the user's
  row actions in Admin → Users (same grant/revoke, same API).
- `backend/.env.example` gained `OPENAI_API_KEY` / `GEMINI_API_KEY` (names only); they were missing.

### Checks

- Backend: 447 tests OK on SQLite (66 new in `thesis/tests/`), `makemigrations --check` clean.
- Frontend: `tsc` clean, `eslint` clean for all new/changed files (2 older warnings elsewhere),
  `npm run build` OK.
- Browser (local SQLite servers): 16/16 checks — locked sidebar and page, checkout by bank/USSD,
  pending payment stored without subscription, shown in admin payments, approval unlocks, lock
  disappears, admin list, revoke → read-only, Users action dialog, Somali at 390 px without overflow.

### Server steps when merged

1. Migrations run on deploy: `billing 0007_payment_product`, `thesis 0001_initial`
   (Neon for local development: `manage.py migrate`).
2. `/opt/sores/backend.env`: `OPENAI_API_KEY`, `GEMINI_API_KEY` (uppercase), optional
   `THESIS_AGENT_PRICE` (default 30.00) and `SEMANTIC_SCHOLAR_API_KEY`.
3. Until US2 is merged, unlocked users see "workspace opens soon".

## Run 2 — Phase 4 US2 (T030–T042): workspace and Chapter One

### Done

- **Backend**:
  - `thesis/agents/outline.py`: the sections of Chapters 1–5, with titles in en/so/ar, guidance for the writer and target lengths scaled by level.
  - `thesis/agents/writer.py`: one call per section. The context holds the settings, the requirements and guideline (quoted as data), the student's details and decisions, summaries of approved chapters, the verified papers and the sections written so far. It writes a chapter summary and saves a new immutable version.
    - The writer is told not to invent statistics, quotes or references. Where a fact is missing it leaves `[Add: …]`.
    - `clean_citations` removes any `[n]` that is not a stored paper; before US3 that is every `[n]`.
    - Instructions the student gives are logged as decisions.
  - Job runners `chapter` and `section` in `jobs.py`. When the writer is down, the chapter returns to its previous status and the job fails with a safe message.
  - Serializers (intake validation, full state with next actions) and the endpoints from contracts/api.md "Theses"/"Chapters" plus `thesis/jobs/{id}`. Other rules:
    - limit on active theses (409 `thesis_max_active`)
    - stale edit (409 `stale_version`)
    - archived thesis cannot change (409 `thesis_not_active`)
    - `thesis_generate` throttle on AI steps
  - New field `Thesis.guideline_text` (migration `thesis 0002_guideline_text`). It holds text read from the uploaded PDF/DOCX guideline: at most 40 pages and 20,000 characters, after the extension and content checks.
- **Frontend**:
  - `/thesis`: list of theses.
  - `/thesis/new`: intake form.
  - `/thesis/[id]`: workspace with stage stepper, chapters, job progress, next step, guideline upload, decision log, archive and delete.
  - `/thesis/[id]/chapters/[n]`: editor with an "AI draft — review" notice. Each section can be edited or regenerated with an instruction; the whole chapter can be rewritten, and the current version approved.
  - Texts are in en/so/ar (`WORK_TEXT`).

### Deviations

- T037: approve logic was already complete in `stages.approve` (Run 1). The approve endpoint adds a check that the previous chapter is approved, and logs the approval as a decision.
- The writer is a plain sequential loop, not a LangGraph graph (research.md R6). It is the same steps with less machinery; LangGraph can still be used for the research agent (US3).
- A manual edit keeps the previous version's summary; summaries are refreshed on AI writes.

### Checks

- Backend: 467 tests OK on SQLite (20 new: `test_chapters_api.py`, `test_writer.py`), `makemigrations --check` clean.
- Frontend: `tsc` and `eslint` clean for the new/changed files, `npm run build` OK.
- Browser (local SQLite servers, fake writer): 22/22 checks. Covered:
  - intake, then the Chapter 1 job with live progress, then the draft
  - adding a decision
  - 8 sections
  - edit, giving version 2
  - regenerating one section with an instruction, giving version 3 with the edit kept
  - approve, moving the stage to research
  - the API refusing Chapter 2 (409 `papers`)
  - the list showing "1 of 5"
  - Somali at 390 px with no overflow

### Server steps when merged

1. Migration `thesis 0002_guideline_text` runs on deploy (Neon: `manage.py migrate`).
2. **Required for writing**: `OPENAI_API_KEY` and/or `GEMINI_API_KEY` in `/opt/sores/backend.env`. Without them every write fails with "The AI writer is not available right now".

## Run 3 — Phase 5 US3 (T043–T053): literature review from real papers

### Done

- **`SourcePaper`** (migration `thesis 0003_source_paper`): metadata comes from the registry only. Each paper has a stable citation number per thesis, and a thesis cannot store the same DOI, the same source id or the same number twice. It also keeps the agent's relevance score and its reason, and an `included` flag.
- **`agents/sources.py`**: one candidate format for every registry.
  - OpenAlex and Crossref reuse `research/literature.py`. The site limit still applies; the student's own paper-search quota is not used.
  - Semantic Scholar Graph API: optional key, at most 1 request per second, one retry after a 429.
  - `resolve_doi` tries OpenAlex, then Semantic Scholar, then Crossref.
  - A PDF link is kept only when it is open access. Full text is read through `literature.pdf_text`.
- **`agents/research.py`**: a LangGraph `plan → search → rank → store → read`.
  - Gemini (with OpenAI as fallback) only writes the search queries and ranks the candidates.
  - It ranks by our own ids (`c12`). Unknown ids, DOIs or titles from the AI are ignored.
  - Without AI, queries come from the title's key terms and ranking uses the keyword method.
  - Results are merged by DOI or near-identical title. Papers already stored are kept, and numbers continue from the highest.
- **`agents/integrity.py`**:
  - Only citations to included papers are kept. The output is written `[1][4]`, so each number is its own link.
  - Reference lists are built from metadata: APA 7 (reused), Harvard and IEEE.
  - It also gives in-text author-date forms, for building documents in US6.
- **Writer**: the Chapter 2 rule reports only what each abstract says. A paper with no abstract falls back to its open-access excerpt.
- **Job `research`**: logs an agent decision. With ≥5 included papers it moves the thesis from research to `ch2`.
- **Endpoints**: `…/research`, `…/papers` (GET; POST by DOI, verified in the registries, 400 for an unknown DOI) and `…/papers/{pid}` (include/exclude, logged as a decision).
- **Frontend**:
  - `/thesis/[id]/papers` (PaperList): source badges, DOI link, open access, the agent's reason, abstract, keep/remove, search again with extra keywords, add by DOI.
  - The workspace shows a papers card.
  - In the editor, citations link to their papers and the reference list is built from metadata.
  - Texts are in en/so/ar.

### Deviations

- No separate "verify" node in the graph. Every candidate is already a registry record (the tools are the only source), and DOIs added by the student are checked with `resolve_doi`.
- `clean_citations` now writes `[1][4]` instead of `[1, 4]`.

### Checks

- Backend: 486 tests OK on SQLite (19 new: `test_sources.py`, `test_research.py`, `test_integrity.py`), `makemigrations --check` clean.
- Frontend: `tsc` and `eslint` clean, `npm run build` OK.
- Browser (local SQLite servers, fake AI and registries): 20/20 checks.
  - Covered: research progress, 10 papers with badges, DOI links, open-access flag and reasons; an unknown DOI refused and a known one added; a paper removed.
  - Chapter 2: the invented `[77]` and the removed paper `[2]` are not cited, citations are links, references are built from metadata.
  - Somali at 390 px with no overflow.

### Server steps when merged

- Migration `thesis 0003_source_paper` runs on deploy (Neon: `manage.py migrate`).
- `OPENALEX_API_KEY` is already set. `SEMANTIC_SCHOLAR_API_KEY` is optional. Gemini is used for planning and ranking; without it the search still works, without AI.
