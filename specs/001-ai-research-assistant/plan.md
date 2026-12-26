# Implementation Plan: AI Research Assistant Workflow, Agent Chat and Survey Header Image

**Branch**: `001-ai-research-assistant` (work is committed to `main`, as the team does) | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

## Summary

There are three user-facing parts, all inside the existing SORES Django + Next.js apps:

1. **Literature search**: a 9-step pipeline built as a **LangGraph `StateGraph`**: keywords → search → collect → dedupe & rank → select → read → analyse → references. It runs in a background thread per run and writes each step's state to a `LiteratureReview` row. The browser polls that row. AI calls go to OpenAI first and Gemini as the fallback. Papers come from OpenAlex, plus Gemini with Google Search for Google Scholar-like results; those are only kept when their DOI is confirmed in OpenAlex. References are built from metadata in APA 7 and IEEE.
2. **Agent chat**: the existing `POST /chat` is answered by a **LangGraph tool-calling agent** on **Gemini**. Its one tool is `search_papers` (OpenAlex), with at most 3 searches per message. When Gemini fails, the current Claude path answers instead. The response shape does not change.
3. **Survey header image**: `POST forms/<id>/theme/banner/generate` runs only when the user clicks the button. It tries OpenAI images first, then the Gemini image model, and stores the picture as the form's banner, the same way an upload is stored.

## Technical Context

- **Language/Version**:
  - backend: Python 3.12, Django 6.1.4, DRF 3.18
  - frontend: TypeScript, Next.js 16.5 (React 19, Tailwind 4)
- **Primary Dependencies**:
  - **New:** `langgraph==1.0.10`, pinned together with `langchain-core==1.0.7` and `langgraph-checkpoint==3.0.1` (see [research.md](./research.md) §1).
  - **Existing:** `pypdf` (PDF text) and `anthropic` (chat fallback).
  - Gemini, OpenAI and OpenAlex are called over plain HTTPS (`urllib`). There are no provider SDKs.
- **Storage**:
  - Postgres (Neon locally and in production; SQLite in tests).
  - One new table, `literature_reviews` (migration `research/0004`).
  - Header images use the existing form `banner` file field (MinIO in production).
- **Testing**: Django `manage.py test` with all network calls mocked, `tsc --noEmit` and `eslint`, plus live smoke runs against the real APIs.
- **Target Platform**: Linux Docker containers on the SORES server (gunicorn), with a modern browser on the client.
- **Project Type**: a web application with `backend/` and `frontend/`.
- **Performance Goals**:
  - A literature run finishes in under 1 minute typically and under 2 minutes at most.
  - A chat reply takes under 30 seconds.
  - A header image is ready in under 1 minute.
- **Constraints**:
  - Requests must stay under the gunicorn timeout, so the long literature run uses a background thread and polling.
  - Provider keys stay server-side.
  - OpenAlex spending is counted against the existing daily per-user and site limits.
  - No new frontend packages.
- **Scale/Scope**:
  - Hundreds of users.
  - At most 10 literature runs and 10 header images per user per day.
  - 50–100 papers per run.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unfilled template, so it sets no project gates. The team's working rules from the repository and conversation are used instead:

| Gate | Status |
|------|--------|
| Secrets never committed; provider keys only in server env | PASS: read from env (`OPENAI_API_KEY` or `OPEN_API_key`, `GEMINI_API_KEY`) |
| Shared Neon DB untouched without permission | PASS: migrations made and tested on SQLite; production applies them on deploy |
| Existing behaviour preserved (chat contract, banner rules, plan gates) | PASS: same endpoints and shapes, with a fallback to the current chat |
| Tests and typecheck green before commit; CI runs them again | PASS: planned per phase |
| UI in en / so / ar, SORES design system, RTL | PASS: local text tables, existing components |

Post-design re-check: still PASS. One new dependency family (LangGraph) was explicitly requested.

## Project Structure

### Documentation (this feature)

```text
specs/001-ai-research-assistant/
├── spec.md              # /speckit-specify
├── plan.md              # this file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/api.md     # Phase 1
├── tasks.md             # /speckit-tasks
├── phases.md            # phase order and status (requested)
└── implementation.md    # what was built, per phase, with verification (requested)
```

### Source Code (repository root)

```text
backend/
├── requirements.txt                 # + langgraph, langchain-core, langgraph-checkpoint (pinned)
├── config/settings.py               # AI keys/models, daily limits
├── assistant/
│   ├── agent.py                     # NEW LangGraph chat agent (Gemini + search_papers tool)
│   ├── views.py                     # ChatView: agent first, Claude fallback
│   └── tests.py
├── research/
│   ├── literature.py                # pipeline steps, AI helpers, API views
│   ├── literature_graph.py          # NEW LangGraph StateGraph of the 9 steps
│   ├── models.py                    # LiteratureReview
│   ├── migrations/0004_literature_review.py
│   ├── urls.py
│   └── test_literature.py
└── forms/
    ├── header_image.py              # NEW image generation (OpenAI → Gemini)
    ├── views.py                     # FormBannerGenerateView
    ├── urls.py
    └── test_header_image.py         # NEW

frontend/src/
├── lib/literature.ts                # API + en/so/ar text
├── lib/forms-api.ts                 # generateBanner()
├── app/(app)/research/literature/[id]/page.tsx
├── app/(app)/research/page.tsx      # + LiteratureList
├── components/research/LiteratureList.tsx
├── components/dashboard/AskBox.tsx  # "Literature search" button
└── components/forms/covers.tsx      # "Generate header image" in the Cover image dialog
```

**Structure Decision**: The existing two-app layout is kept. Agent graphs sit next to the feature they serve (`assistant/agent.py`, `research/literature_graph.py`), which follows the existing app-per-domain convention.

## Complexity Tracking

| Addition | Why Needed | Simpler Alternative Rejected Because |
|----------|------------|--------------------------------------|
| LangGraph dependency | Requested by the team for the agents. It gives explicit nodes and edges, conditional tool loops and a recursion limit | A hand-written loop works, but it does not meet the request |
| Background thread per literature run | Runs take 20–60 s, which is longer than safe request time | A task queue (Celery/RQ) would need new infrastructure (broker and worker container) on the server |
| Pinned older LangGraph stack (1.0.x) | The newest `langchain-core` needs a native DLL that Windows Application Control blocks on the team's machines | The latest versions work only on the Linux server, so the code could not be run or tested locally |
