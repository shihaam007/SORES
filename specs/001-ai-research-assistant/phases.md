# Phases: AI Research Assistant, Agent Chat, Survey Header Image

Each phase starts only when the one before it has finished and passed its check. Status is updated as work moves on.

## Spec Kit phases

| # | Phase | Command | Output | Status |
|---|-------|---------|--------|--------|
| 1 | Specify | `/speckit-specify` | [spec.md](./spec.md), [checklists/requirements.md](./checklists/requirements.md) | ✅ Done: 4 stories, 34 requirements, checklist 16/16 |
| 2 | Plan | `/speckit-plan` | [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/api.md](./contracts/api.md), [quickstart.md](./quickstart.md) | ✅ Done: constitution gates pass |
| 3 | Tasks | `/speckit-tasks` | [tasks.md](./tasks.md) | ✅ Done: 34 tasks in 7 implementation phases |
| 4 | Implement | `/speckit-implement` | code + [implementation.md](./implementation.md) | ✅ Done: 34/34 tasks, 383 backend tests OK |

## Implementation phases (from tasks.md)

| Phase | Scope | Tasks | Done when | Status |
|-------|-------|-------|-----------|--------|
| I-1 Setup | settings, pinned LangGraph | T001–T003 | settings load; `pip check` clean | ✅ |
| I-2 Foundational | `LiteratureReview` model and migration; AI helpers with fallback | T004–T006 | migration created on SQLite; helpers tested | ✅ |
| I-3 US1 Literature search (MVP) | LangGraph pipeline, PDF reading, results page | T007–T017 | research tests green; live run finishes | ✅ |
| I-4 US2 Keep and revisit | My research list, delete, save papers | T018–T021 | owner-only tests green | ✅ |
| I-5 US4 Agent chat | LangGraph agent on Gemini, Claude fallback | T022–T024 | assistant tests green; live answer cites papers | ✅ |
| I-6 US3 Header image | generate endpoint and button | T025–T030 | forms tests green; button shows the result or a clear message | ✅ |
| I-7 Polish | full checks, live smoke, records | T031–T034 | everything recorded in implementation.md | ✅ |

## After the phases (needs the team)

1. Commit and push. CI runs the tests, then deploys, and migration `research 0004` is applied on the server.
2. Add `GEMINI_API_KEY` (and `OPENAI_API_KEY` when it has credit) to `/opt/sores/backend.env` on the server, then restart the backend.
3. Enable Gemini billing for Google Search grounding (Scholar source) and image generation, and add OpenAI credit.
