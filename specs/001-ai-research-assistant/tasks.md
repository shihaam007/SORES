---
description: "Tasks for AI Research Assistant Workflow, Agent Chat and Survey Header Image"
---

# Tasks: AI Research Assistant Workflow, Agent Chat and Survey Header Image

**Input**: Design documents from `specs/001-ai-research-assistant/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/api.md](./contracts/api.md)

**Tests**: Included. Every SORES backend feature ships with Django tests, and CI runs them before deploy. All network calls are mocked.

**Organization**: Tasks are grouped by user story. `[x]` marks work that already exists in the working tree from the first build of the literature pipeline (2026-12-27). It is kept here so the story is complete.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 Literature search · US2 Keep and revisit · US3 Header image · US4 Agent chat

---

## Phase 1: Setup

- [x] T001 Add AI settings (`OPENAI_API_KEY`/`OPEN_API_key`, `OPENAI_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `LITERATURE_RUNS_PER_USER_DAY`, `LITERATURE_RUN_INLINE`) in backend/config/settings.py
- [x] T002 Add image settings `OPENAI_IMAGE_MODEL` (default `gpt-image-2`), `GEMINI_IMAGE_MODEL` (default `gemini-3.1-flash-image`) and `HEADER_IMAGES_PER_USER_DAY` (default 10) in backend/config/settings.py
- [x] T003 Pin `langgraph==1.0.10`, `langchain-core==1.0.7` and `langgraph-checkpoint==3.0.1` in backend/requirements.txt (research.md §1)

---

## Phase 2: Foundational (blocks US1, US2 and US4)

- [x] T004 Create the `LiteratureReview` model with fields per data-model.md (`LiteratureReview.owner`, `.title`, `.locale`, `.status`, `.stage`, `.keywords`, `.sources`, `.collected`, `.unique`, `.papers`, `.analysis`, `.provider`, `.error`) in backend/research/models.py
- [x] T005 Generate migration backend/research/migrations/0004_literature_review.py on SQLite (never against Neon)
- [x] T006 Implement the shared AI helpers `_openai`, `_gemini`, `parse_json` and `ask_json` (OpenAI → Gemini) in backend/research/literature.py

**Checkpoint**: the model exists and AI calls with fallback work.

---

## Phase 3: User Story 1 - Literature search from a research title (P1) 🎯 MVP

**Goal**: A title goes in; 9 visible steps run; a review with 10–20 papers, `[n]` citations and APA/IEEE references comes out.

**Independent Test**: quickstart.md scenarios A–C.

### Tests

- [x] T007 [P] [US1] Pipeline tests in backend/research/test_literature.py:
  - a full run on Gemini when OpenAI has no key
  - OpenAI used first when it answers
  - both AIs down leads to "failed"
  - a Scholar `429` is skipped
  - duplicate merge, and APA/IEEE format
- [x] T008 [P] [US1] Tests in backend/research/test_literature.py:
  - the graph runs every node in order and records `stage` 2→9
  - a selected paper without an abstract reads its open-access PDF, with `LiteratureReview.papers` item `read_from = "pdf"` per data-model.md
  - private and non-https PDF URLs are refused

### Implementation

- [x] T009 [US1] Steps `keywords`, `search_openalex`, `search_scholar` (DOI verified in OpenAlex), `dedupe`, `rank`, `choose`, `analyse`, `apa` and `ieee` in backend/research/literature.py
- [x] T010 [US1] Add `read_pdfs()` in backend/research/literature.py:
  - Only `https` URLs whose host resolves to public IPs are fetched.
  - At most 4 PDFs, 8 MB and 15 s each.
  - The first 3 pages are read with `pypdf`.
  - The text fills the abstract for selected papers that have none, and `read_from` is set per data-model.md `LiteratureReview.papers`.
- [x] T011 [US1] Build the LangGraph `StateGraph` in backend/research/literature_graph.py:
  - Nodes: `keywords → search → collect → dedupe_rank → select → read → analyse → references`.
  - Each node saves `LiteratureReview.stage` and its results (data-model.md).
  - A failed node routes to a `fail` end.
- [x] T012 [US1] Make `run_pipeline()` in backend/research/literature.py invoke the graph from T011. Keep the thread, `on_commit` start, interruption expiry and error handling.
- [x] T013 [US1] API `POST/GET research/literature` and `GET/DELETE research/literature/{id}` per contracts/api.md (plan gate, `LITERATURE_RUNS_PER_USER_DAY`, owner-only) in backend/research/literature.py and backend/research/urls.py
- [x] T014 [P] [US1] API client and en/so/ar text in frontend/src/lib/literature.ts
- [x] T015 [US1] "Literature search" button in the Research assistant tab in frontend/src/components/dashboard/AskBox.tsx
- [x] T016 [US1] Results page in frontend/src/app/(app)/research/literature/[id]/page.tsx:
  - the 9-step progress, polling every 2 s
  - stats and sources, keywords and Boolean query
  - analysis sections
  - an APA/IEEE switch and copy
- [x] T017 [US1] Show where each paper was read from (abstract / PDF) on the results page in frontend/src/app/(app)/research/literature/[id]/page.tsx

**Checkpoint**: US1 works end to end (quickstart A–C).

---

## Phase 4: User Story 2 - Keep and revisit results (P2)

**Goal**: Runs are listed under My research, can be reopened and deleted, and papers can be saved.

**Independent Test**: quickstart.md scenarios D–E.

- [x] T018 [P] [US2] Owner-only list, get and delete tests in backend/research/test_literature.py
- [x] T019 [P] [US2] `LiteratureList` component (status, counts, refreshes while running, delete) in frontend/src/components/research/LiteratureList.tsx
- [x] T020 [US2] Render `LiteratureList` on My research in frontend/src/app/(app)/research/page.tsx
- [x] T021 [US2] Save to My saved papers from the results page with `useSavedPapers` in frontend/src/app/(app)/research/literature/[id]/page.tsx

**Checkpoint**: US1 and US2 both work on their own.

---

## Phase 5: User Story 4 - Research chat answered by an agent (P2)

**Goal**: `POST chat` is answered by a LangGraph agent on Gemini that can search papers. Claude is the fallback. The contract does not change.

**Independent Test**: quickstart.md scenarios F, G and I.

### Tests

- [x] T022 [P] [US4] Agent tests in backend/assistant/tests.py:
  - A direct answer makes no tool call.
  - A `functionCall` runs `search_papers`, then answers with the paper.
  - Searches are capped at 3.
  - A Gemini failure falls back to the Claude path.
  - Plan and validation errors stay the same.

### Implementation

- [x] T023 [US4] Create backend/assistant/agent.py:
  - The LangGraph graph is `agent ⇄ tools → END`. The `agent` node calls Gemini with the `search_papers(query, from_year?)` function declaration, and the `tools` node runs the OpenAlex search, returns the top 5 papers, and limits searches to 3.
  - The recursion limit is 10.
  - `answer(messages, user)` returns the text, or raises `AgentUnavailable`.
- [x] T024 [US4] In backend/assistant/views.py, `ChatView` tries `agent.answer` first and falls back to the existing Claude call. The response shape and error codes stay as in contracts/api.md.

**Checkpoint**: the chat answers through the agent, cites real papers, and never breaks when Gemini is down.

---

## Phase 6: User Story 3 - Generate a survey header image on request (P3)

**Goal**: A "Generate header image" button with an optional hint creates a banner only on click.

**Independent Test**: quickstart.md scenario H.

### Tests

- [x] T025 [P] [US3] Tests in backend/forms/test_header_image.py:
  - The editor gets a banner saved, the cover is cleared, and the old file is deleted.
  - A viewer gets 403.
  - A plan without the AI assistant gets 403 `plan_feature`.
  - No provider gives 503 `image_unavailable` with the banner unchanged.
  - A bad image signature is rejected.
  - The daily limit gives 429.
  - The prompt contains the title and hint and forbids text.

### Implementation

- [x] T026 [US3] Image generation (OpenAI → Gemini, signature and size check, prompt) in backend/forms/header_image.py
- [x] T027 [US3] `FormBannerGenerateView` (editor access, `ai_assistant` gate, `HEADER_IMAGES_PER_USER_DAY` counter, saves to `Form.banner` like an upload, audit log) in backend/forms/views.py
- [x] T028 [US3] Route `forms/<id>/theme/banner/generate` in backend/forms/urls.py
- [x] T029 [P] [US3] `generateBanner(id, hint)` in frontend/src/lib/forms-api.ts
- [x] T030 [US3] "Generate header image" button with an optional hint field in the Cover image dialog, with en/so/ar text and friendly errors, in frontend/src/components/forms/covers.tsx

**Checkpoint**: all four stories work on their own.

---

## Phase 7: Polish & Cross-Cutting

- [x] T031 Run `manage.py check`, `makemigrations --check` and the full backend test suite on SQLite. Record the results in specs/001-ai-research-assistant/implementation.md
- [x] T032 Run `tsc --noEmit` and `eslint` on all changed frontend files. Record the results in specs/001-ai-research-assistant/implementation.md
- [x] T033 Live smoke run against the real APIs (literature run, chat question, image request). Record the results in specs/001-ai-research-assistant/implementation.md
- [x] T034 Update the phase status in specs/001-ai-research-assistant/phases.md and tick the finished tasks in this file

---

## Dependencies & Execution Order

- **Setup (T001–T003)** comes first.
- **Foundational (T004–T006)** blocks US1, US2 and US4. US3 only needs T002.
- **US1 (Phase 3)** depends on the Foundational phase. **US2** depends on US1's run data.
- **US4 (Phase 5)** depends on T003 (LangGraph) and the OpenAlex helpers. It does not depend on US1 or US2.
- **US3 (Phase 6)** depends only on T002. It can run alongside Phases 3–5.
- **Polish** comes last.

```text
Setup → Foundational → US1 → US2
              │
              ├────────→ US4 (agent chat)
Setup(T002) ─────────→ US3 (header image)
                          ↓
                        Polish
```

## Parallel Examples

- **US1**: T008 (tests) can run alongside T010 (PDF reading) and T017 (UI), which are in different files.
- **US4**: T022 (tests) can run alongside T023 (agent), and T024 follows T023.
- **US3**: T025, T029 and T026 are parallel. T027 → T028 → T030 run in order.
- **Across stories**: US3 and US4 can be built at the same time as soon as Setup is done.

## Implementation Strategy

1. **MVP**: US1, which already exists, plus T008 and T010–T012 (LangGraph and PDF). This is the core value.
2. **Increment 2**: US2 (done) and US4, the agent chat, which improves the most-used screen.
3. **Increment 3**: US3, the header image. It is ready to work once image billing is on.
4. Each increment ends with its checkpoint and the Phase 7 checks, and is recorded in implementation.md and phases.md.
