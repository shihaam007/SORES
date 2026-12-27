# Implementation Plan: AI Thesis Agent

**Branch**: `feature/ai-thesis-agent` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

## Summary

A paid ($30 one-time) module that takes a student from research title to a formatted Thesis Book,
one approved chapter at a time. A new `thesis` Django app holds the workflow, versions, papers,
data and jobs; new `/thesis` pages give the workspace. A Gemini research agent finds papers only
through free registries (OpenAlex, Semantic Scholar, Crossref) and returns IDs that the system
verifies; an OpenAI writer drafts sections from approved context, verified papers and computed
statistics, citing only stored papers. Payment reuses the existing WaafiPay checkout; access is a
server-side permission that Super Admins can grant or revoke.

## Technical Context

**Language/Version**: Python 3.13 (Django 6.1, DRF 3.18); TypeScript 5 (Next.js 16, React 19)

**Primary Dependencies**: existing only: LangGraph 1.0.10 / langchain-core 1.0.7, pypdf, xlrd;
OpenAI and Gemini over HTTPS (existing helpers in `research/literature.py`). No new packages.

**Storage**: PostgreSQL (Neon dev, Docker Postgres prod); private media for uploads and documents

**Testing**: Django test runner on SQLite, mocked AI/registry/gateway calls; tsc, eslint, build;
Playwright smoke run for the main flow

**Target Platform**: Linux VPS (Docker) behind sores.so; team develops on Windows

**Project Type**: web application (backend + frontend)

**Performance Goals**: chapter draft ≤ 3 min with live progress; research step ≤ 2 min;
API reads < 500 ms

**Constraints**: no native-DLL packages (Windows Application Control); AI costs well below $30 per
thesis; free academic sources only; no invented references or data

**Scale/Scope**: hundreds of paying students in year one; ≤ 3 active theses each; ~9 tables,
~35 endpoints, ~9 pages

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Status |
|-----------|------|--------|
| I. Secrets | Keys only from env (`OPENAI_API_KEY`, `GEMINI_API_KEY`, optional `SEMANTIC_SCHOLAR_API_KEY`); never sent to the browser; missing key → clear "service unavailable" | PASS |
| II. Shared data | Tests on SQLite with mocks; migrations for `thesis` + one additive `billing` migration; uploads private and owner-only; identifiers excluded from AI input | PASS |
| III. Green tests | Each phase ends with backend tests, tsc, lint, build; permission and gate tests for every endpoint | PASS |
| IV. Preserve behaviour | New app and pages; outside edits are small and listed below; plan payments path unchanged and regression-tested | PASS (one justified change, see Complexity Tracking) |
| V. Trilingual UI | `thesis-text.ts` en/so/ar, RTL, 390 px layouts; thesis content language per thesis | PASS |

Post-design re-check: PASS. No new dependencies.

## Architecture

```text
 Browser (/thesis pages) ──REST──▶ thesis API (DRF, HasThesisAccess on every view)
                                        │
                                        ▼
                                 Orchestrator (stage machine + GenerationJob, 1 per thesis)
                         ┌──────────────┼───────────────────────────┬──────────────────┐
                         ▼              ▼                           ▼                  ▼
              Research agent       Writer agent               Analysis engine      Document builder
              (Gemini, LangGraph)  (OpenAI → Gemini fallback)  (pure Python stats)  (DOCX + print view)
                 │ tools only           ▲   ▲                       │                  ▲
                 ▼                      │   │                       ▼                  │
   OpenAlex · Semantic Scholar · Crossref   │                AnalysisResult ───────────┤
                 │ IDs → verify → store     │                                          │
                 ▼                          │                                          │
             SourcePaper ───────────────────┘  approved ChapterVersions + Decisions ───┘
```

- **Handoff is data, not conversation**: the research agent's only output is verified
  `SourcePaper` rows; the analysis engine's only output is `AnalysisResult`. The writer reads
  those plus approved chapter summaries and decisions.
- **Integrity guards** (code, not prompts): citation numbers must exist; reference lists come from
  metadata; Chapter 4 numbers must appear in `AnalysisResult` (a checker flags any number in the
  narrative that is not in a table and asks the writer to fix it once, else removes the sentence);
  Chapter 4 cannot run without a confirmed dataset.
- **Gates**: every generate/approve/document endpoint checks the stage machine on the server.
- **Jobs**: background thread per job, progress saved to `GenerationJob`; stale after 15 min;
  token usage recorded; per-user daily and per-thesis token limits.

## Changes to existing code (all small)

| File | Change |
|------|--------|
| `billing/models.py` + migration | `Payment.product`, `Payment.user`, nullable `subscription` with check constraint |
| `billing/checkout.py` | `apply_result` dispatches `thesis_agent` payments to `thesis.access.grant_from_payment` |
| billing admin payment list / reports | render rows without a subscription (product label, user) |
| `config/settings.py`, `config/urls.py` | `THESIS_*` settings; include `thesis.urls` |
| `forms` | one helper to create a draft form from a validated builder document (if none fits) |
| `frontend/src/app/(app)/layout.tsx` | sidebar entry with lock/price from `GET thesis/access` |
| admin user page + admin nav | "Thesis Agent access" card; `/admin/thesis` link |

## Project Structure

### Documentation (this feature)

```text
specs/002-ai-thesis-agent/
├── plan.md  research.md  data-model.md  quickstart.md
├── contracts/api.md
├── checklists/requirements.md
└── tasks.md            # next: /speckit-tasks
```

### Source Code (repository root)

```text
backend/thesis/
├── models.py           # ThesisAccess, Thesis, Chapter, ChapterVersion, SourcePaper, Decision,
│                       # Dataset, AnalysisResult, GenerationJob, ThesisDocument
├── access.py           # has_access, grant, revoke, grant_from_payment, HasThesisAccess
├── checkout.py         # $30 payment via billing.checkout / gateways
├── stages.py           # stage machine and gates
├── jobs.py             # background runner, locks, limits, token accounting
├── agents/
│   ├── research.py     # Gemini LangGraph agent + tools
│   ├── sources.py      # OpenAlex/Crossref (reuse) + Semantic Scholar (new) + DOI verify
│   ├── writer.py       # OpenAI writer, section prompts per chapter, fallback
│   └── integrity.py    # citation and number checks
├── analysis/
│   ├── data.py         # CSV/XLSX/form → table, schema detection, identifier flags
│   ├── stats.py        # descriptive + tests (pure Python)
│   └── charts.py       # SVG + PNG
├── documents/
│   ├── docx.py         # stdlib DOCX writer
│   └── book.py         # proposal / book assembly
├── views.py  admin_views.py  serializers.py  urls.py
└── tests/              # test_access, test_checkout, test_stages, test_research,
                        # test_writer, test_stats, test_documents, test_api

frontend/src/
├── app/(app)/thesis/   page.tsx, new/, checkout/, [id]/ (workspace, chapters/[n], papers, data, print)
├── app/(app)/admin/thesis/page.tsx
├── components/thesis/  Stepper, ChapterEditor, SectionCard, VersionList, PaperList,
│                       DataMapper, AnalysisTables, JobProgress, LockedCard
└── lib/thesis-api.ts, lib/thesis-text.ts
```

**Structure Decision**: web application; new backend app `backend/thesis` and frontend route group
`frontend/src/app/(app)/thesis`, following the existing app-per-domain layout.

## Implementation Phases

| Phase | Scope | Done when |
|-------|-------|-----------|
| **P1 Access & payment** (US1) | models `ThesisAccess`; Payment change; `$30` checkout; admin grant/revoke + audit; sidebar lock; locked page | a user without access is refused on every endpoint; paid (mocked gateway) or granted user gets in; plan checkout regression tests green |
| **P2 Workspace & Chapter 1** (US2, US7) | Thesis/Chapter/Version/Decision/Job models; stage machine; jobs runner; writer agent; intake + workspace + chapter editor; versions/restore | intake → Ch1 draft → section regenerate → approve; Ch2 refused before approval; resume on another device |
| **P3 Research & Chapter 2** (US3) | Semantic Scholar helper; research agent with tools; DOI verify; papers page; Ch2 writer with citation guard; reference formatter | every stored paper verified; no unknown citation survives; ≥ 5 papers gate |
| **P4 Chapter 3, questionnaire, proposal** (US4) | Ch3 writer; questionnaire → draft Form; DOCX writer; print view; proposal download | draft form appears in /forms unpublished; proposal DOCX opens in Word |
| **P5 Data & Chapter 4** (US5) | upload/form data, mapping UI, stats engine, charts, Ch4 writer with number guard | fixture results match expected values exactly; Ch4 refused without data |
| **P6 Chapter 5 & Thesis Book** (US6) | Ch5 writer; full book assembly (front matter, lists, appendices) | book DOCX complete and ordered; blocked until all approved |
| **P7 Limits, admin usage, polish** | daily/token limits; admin usage & cost page; en/so/ar review; mobile; Playwright smoke; docs | all checks green; cost per thesis measured on 3 test theses and below target |

Each phase is a separate branch → review → merge → deploy, so value ships early (P1+P2 is a
sellable MVP for Chapter One).

## Security, privacy and cost

- **Access**: permission class on every view; owner-scoped querysets (404 for others); admin
  endpoints Super Admin only; revoke → read-only.
- **Payments**: server-side price; gateway-confirmed amount and currency; idempotent grant.
- **Uploads**: type and content sniffing (existing `forms.files`), size/row limits, private storage,
  `Content-Disposition: attachment`, no execution of formulas.
- **AI input**: no raw personal data; identifiers dropped; prompts include only what the step needs.
- **Prompt injection**: paper abstracts and uploaded guideline text are passed as quoted data, never
  as instructions; the writer's output is checked by code (citations, numbers).
- **Outbound fetches**: public HTTPS only via the existing safe fetcher; OA PDFs only.
- **Rate limits**: DRF throttles on generate endpoints; per-user daily jobs; per-thesis token budget.
- **Cost**: tokens recorded per job; admin usage page; summaries instead of full chapters as
  context; cheaper model for queries/ranking, stronger model only for chapter writing (settings).

## Testing

- Unit: stage machine, access rules, citation/number guards, stats (against known textbook values),
  DOCX structure (zip parts and XML), Semantic Scholar/OpenAlex parsers.
- API: every endpoint × {anonymous, no access, revoked, owner, other user, Super Admin}.
- Integration: full flow with mocked AI and registries from intake to book.
- Regression: existing billing checkout and forms tests unchanged and green.
- Manual/E2E: [quickstart.md](./quickstart.md).

## Dependencies and prerequisites

- OpenAI account with credit and Gemini billing (both keys exist locally; must be added to
  `/opt/sores/backend.env` on the server with uppercase names).
- WaafiPay merchant configuration already in production; a test wallet for staging checks.
- Optional Semantic Scholar API key (free) for higher rate limits.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Editing `billing.Payment` and `checkout.apply_result` (Principle IV) | one gateway, webhook and admin approval path for all SORES payments | a separate payment model would duplicate webhook routing, refunds and the admin bank-transfer screen |
