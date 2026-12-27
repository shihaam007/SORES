# Implementation: AI Research Assistant, Agent Chat, Survey Header Image

Record of `/speckit-implement`, phase by phase. Each phase began only after the one before it passed its check.
Local runs use SQLite (`DATABASE_URL=` empty), never the shared Neon database.

## I-1 Setup ✅ (T001–T003)

- `backend/config/settings.py`: `OPENAI_API_KEY` (or `OPEN_API_key`), `OPENAI_MODEL`, `GEMINI_API_KEY`,
  `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_BACKUP_MODEL` (`gemini-flash-lite-latest`),
  `LITERATURE_RUNS_PER_USER_DAY`, `LITERATURE_RUN_INLINE`, `OPENAI_IMAGE_MODEL`, `GEMINI_IMAGE_MODEL`,
  `HEADER_IMAGES_PER_USER_DAY`.
- `backend/requirements.txt`: `langgraph==1.0.10`, `langchain-core==1.0.7`, `langgraph-checkpoint==3.0.1`.
  Newer langchain-core loads a native `uuid_utils` DLL that Windows Application Control blocks on the dev machine.
  Checkpoint 4.x fails with this core. `pip check` is clean.

## I-2 Foundational ✅ (T004–T006)

- `LiteratureReview` model and migration `research/0004_literature_review.py`.
- AI helpers in `backend/research/literature.py`:
  - `ask_json` tries OpenAI first, then Gemini.
  - `gemini_generate` is shared by the pipeline and the chat agent.
  - On 500/502/503/504, `gemini_generate` retries once after 2 s, then tries the backup model.

## I-3 US1 Literature search ✅ (T007–T017)

- `backend/research/literature_graph.py`: LangGraph `StateGraph` with these nodes:
  keywords → search → collect → dedupe_rank → select → read → analyse → references.
  - Each node saves its step (2–9), so the progress bar follows the run.
  - An AI failure routes to a `fail` node, which marks the run failed.
- PDF reading (`pdf_text`, `read_papers`):
  - Only public https URLs; every resolved IP must be global, and redirects are checked again.
  - 8 MB limit, `%PDF` check, first 3 pages, at most 4 PDFs per run.
  - Each paper records `read_from` (abstract / pdf / title).
- The results page shows the "Read: …" badge for each paper.

## I-4 US2 Keep and revisit ✅ (T018–T021)

- My research list (`LiteratureList`), delete, and save papers to My saved papers.
- Owner-only tests pass.

## I-5 US4 Agent chat ✅ (T022–T024)

- `backend/assistant/agent.py`: LangGraph `agent ⇄ tools → END` on Gemini, using function calling.
  - The tool is `search_papers(query, from_year?)`. It runs an OpenAlex search, returns the top 5 papers, and is capped at 3 searches per question.
  - After 3 searches Gemini gets no tools and must answer. The recursion limit is 10.
  - Model turns are sent back unchanged, so Gemini's thought signatures are kept.
- `ChatView` tries the agent first. On `AgentUnavailable` it uses the existing Claude call.
  The response shape and error codes are unchanged.
- Tests: 7 new agent tests in `backend/assistant/tests.py`. The old Claude-path tests run with the agent off.

## I-6 US3 Header image ✅ (T025–T030)

- `POST forms/{id}/theme/banner/generate` (`FormBannerGenerateView`):
  - Requires editor access and the `ai_assistant` plan, otherwise 403 `plan_feature`.
  - Daily limit per user, otherwise 429 `image_limit`. A failed attempt does not count.
  - When no provider makes an image it returns 503 `image_unavailable` and the banner stays as it was.
  - The image is saved as `Form.banner` like an upload. It clears the ready-made cover and deletes the old file.
  - Audit log entry `form.banner_generated`.
- Cover image dialog (`frontend/src/components/forms/covers.tsx`):
  - An "AI header image" box with an optional style field and a **Generate header image** button.
  - The image is made only when the button is clicked.
  - Text in en/so/ar is in `forms-text.ts`, and errors are shown as friendly messages.
- Tests: `backend/forms/test_header_image.py`, 10 tests.

## I-7 Polish ✅ (T031–T034)

### Checks (T031, T032)

| Check | Result |
|-------|--------|
| `manage.py check` | no issues |
| `makemigrations --check` | no changes |
| `pip check` | no broken requirements |
| Full backend suite (`DATABASE_URL= manage.py test`) | **383 tests OK** |
| `tsc --noEmit` | clean |
| `eslint` on every changed frontend file | clean |

### Live smoke run against the real APIs (T033), 2026-12-27

| Scenario | Result |
|----------|--------|
| Literature run (LangGraph), "Climate change effects on pastoralist livelihoods in Somalia" | done in 21 s, provider gemini, 50 papers collected, 20 chosen, analysis with [n] citations. Scholar skipped (Gemini Search: 429). |
| First try of the same run | Gemini answered 503 (busy). The run failed cleanly, which led to the retry and backup model. |
| Chat agent, Somali greeting | answered directly in Somali, 3.4 s, no search |
| Chat agent, research question (HTTP `POST /chat`) | searched OpenAlex and cited real papers (e.g. Koomson et al., 2021; Muluye et al., 2020), about 15 s |
| Header image (HTTP `POST …/banner/generate`) | 503 `image_unavailable` with the friendly message. OpenAI 429 (no credit), Gemini image 429 (needs billing). Banner unchanged. |

## Follow-up: Crossref as a third database

Google Scholar (Gemini Search) answers 429 until Gemini billing is on, which left OpenAlex as the only source.
Crossref (free, no key) is now searched at the same time as OpenAlex and Scholar (`search_crossref`).
Shared DOIs are merged, and a source that fails is skipped and noted.

| Check | Result |
|-------|--------|
| Full backend suite | **385 tests OK** (2 new Crossref tests) |
| Live run, "Saameynta lacagta mobilka ee ganacsiga yaryar ee Muqdisho" | done in 36 s: OpenAlex 52 + Crossref 40 = 92 papers; 20 chosen (11 OpenAlex, 9 Crossref); Somali analysis |

## Open items (need the team)

1. Commit and push. CI deploys and applies migration `research 0004`.
2. Put `GEMINI_API_KEY` (and `OPENAI_API_KEY` once it has credit) in `/opt/sores/backend.env`, then restart the backend.
3. Gemini billing is needed for Google Scholar grounding and for header images. OpenAI needs credit.
   Until then, literature search and chat run on Gemini text, and the image button shows the "try again later" message.
