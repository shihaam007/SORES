# Research: AI Research Assistant, Agent Chat, Survey Header Image

All "NEEDS CLARIFICATION" items from the plan are resolved below. Findings were checked against the live services on 2026-12-27.

## 1. Agent framework: LangGraph version

- **Decision**: Pin `langgraph==1.0.10`, `langchain-core==1.0.7` and `langgraph-checkpoint==3.0.1`. Use `StateGraph`, `START`, `END`, `add_conditional_edges` and `compile().invoke(state, {"recursion_limit": n})`. Use no LangChain model wrappers.
- **Rationale**:
  - The team asked for LangGraph. The latest `langgraph 1.3.6` pulls `langchain-core 1.9.6`, which imports the native `uuid_utils` DLL, and Windows Application Control blocks that DLL on the team's PCs (`ImportError: DLL load failed`).
  - The 1.0.x stack imports and runs locally (a test graph returned the expected state), and `pip check` is clean.
  - Combinations that did not work:
    - `langgraph 1.0.10` with `langgraph-checkpoint 4.4.2` fails with `Reviver(allowed_objects)`. Checkpoint must be below 4.
    - `langchain-core 0.3` is missing the modules langgraph 1.x needs.
- **Alternatives considered**:
  - Latest versions: they work only on Linux, so the code could not be tested locally.
  - A hand-written loop: it does not meet the request.
  - `langchain-google-genai` with `create_react_agent`: it adds another SDK and more native dependencies. Plain REST calls inside graph nodes are enough.

## 2. AI providers and models

- **Decision**:
  - **Literature text steps (keywords, analysis):** OpenAI `gpt-5.4-mini` (JSON mode) first, then Gemini `gemini-3.5-flash-lite` with `responseMimeType: application/json`.
  - **Chat agent:** Gemini, the same model, with function calling.
  - Every model name can be set with env variables (`OPENAI_MODEL`, `GEMINI_MODEL`, `OPENAI_IMAGE_MODEL`, `GEMINI_IMAGE_MODEL`).
- **Rationale** (live checks):
  - The OpenAI key is valid, but it returns `429 credit_balance_exhausted`, so it fails fast and the code falls through to Gemini.
  - Gemini `gemini-2.5-flash` is "no longer available to new users". `gemini-3.5-flash-lite` answers plain requests on the free tier.
  - The team's instruction is "the API is in the backend, it's Gemini".
- **Alternatives considered**:
  - Claude for everything: it is already the chat fallback, but the team chose Gemini for the agent.
  - Gemini 3.5 Flash (non-lite): its quota is exhausted on the free tier right now.

## 3. Google Scholar and similar sources

- **Decision**:
  - Use Gemini with the `google_search` tool, asking for up to 20 papers as `{title, doi}`.
  - Each DOI is looked up in OpenAlex (`/works/doi:…`, which is free) and kept only if found. The OpenAlex record (all authors, abstract) replaces Gemini's text.
  - A failure, such as `429` with no grounding quota, leaves the source as "skipped". The run is not failed.
- **Rationale**: Google Scholar has no official API, and scraping it breaks its terms. Grounded search with DOI verification gives Scholar-like coverage with no invented papers.
- **Current state**: grounding returns `429` until Gemini billing is enabled. The code is ready and skips the source cleanly.
- **Alternatives considered**: SerpAPI, a paid third party with no key available; Semantic Scholar, Crossref and arXiv, which the team did not choose.

## 4. OpenAlex collection (50–100 papers)

- **Decision**: Two requests per run, so at most 100 results:
  - a semantic search on the title (`search.semantic`, up to 50)
  - a keyword search with the AI's Boolean query (`search`, `per-page=50`)
- **Rationale**: This reuses the existing key, daily per-user count and site spending limit (`papers._spend`). A live run returned 100 papers in about 4 seconds.

## 5. Duplicates and ranking

- **Decision**:
  - **Duplicates:** two papers are the same when they share a DOI, or when one of them has no DOI and the titles match at difflib ratio 0.95 or higher. Two different DOIs always mean two papers.
  - **Score:** `0.6·relevance + 0.25·log-citations + 0.15·recency (20-year window)`. Relevance is `0.6·key-term overlap + 0.3·search order + 0.1 if found by both sources`.
  - **Selection:** the top 20 papers that have an abstract, filled up to at least 10 with others.
- **Rationale**:
  - The deterministic score is explainable and needs no extra AI calls.
  - The earlier 0.92 title threshold merged "study number 1" and "study number 2" in tests, which is why different DOIs now always stay apart.

## 6. Reading PDFs

- **Decision**:
  - Read the abstract first.
  - For selected papers without an abstract, download the open-access PDF (`best_oa_location.pdf_url`) and extract the first 3 pages with `pypdf`. Use at most 4 PDFs per run, 8 MB and 15 s each.
  - Only `https` URLs are fetched, and only when their host resolves to public IP addresses (SSRF guard).
- **Rationale**: The team chose "abstracts first". The new brief asks for "PDFs or abstracts". This covers both with little extra time and cost.

## 7. References and citations

- **Decision**:
  - The AI cites papers only as `[n]`. The server removes numbers that are out of range.
  - References are built in code: APA 7 (up to 20 authors, then an ellipsis and the last author) and IEEE (more than 6 authors becomes "et al.").
  - The page shows numeric citations for IEEE, and turns them into `(Surname et al., Year; …)` for APA.
- **Rationale**: This guarantees the spec's "never invented" rule (SC-003).

## 8. Long runs within request limits

- **Decision**:
  - `POST` creates the row and starts a daemon thread after commit (`transaction.on_commit`). The thread runs the graph and writes `stage` and results after every node.
  - The browser polls every 2 seconds.
  - Runs still "running" after 15 minutes are marked failed ("interrupted").
- **Rationale**: This works on any gunicorn worker, because the state is in Postgres and not in the process cache. It needs no broker.

## 9. Chat agent design

- **Decision**: The graph `agent ⇄ tools → END`:
  - The `agent` node calls Gemini with the conversation, the system prompt and one function declaration: `search_papers(query, from_year?)`.
  - When Gemini returns a `functionCall` and fewer than 3 searches have been made, the graph goes to `tools`. That node runs an OpenAlex search, puts the top 5 papers (title, year, venue, link, a short abstract) back as a `functionResponse`, and returns to `agent`.
  - Otherwise the graph ends with Gemini's text.
  - The recursion limit is 10.
  - On any Gemini error the view uses the current Claude call. The API response shape stays the same.
- **Rationale**: This is the smallest agent that meets FR-031 to FR-034, and the papers it cites are the ones actually retrieved.

## 10. Header image

- **Decision**:
  - Use OpenAI Images (`gpt-image-2`, 1536×1024, webp) first, then Gemini `gemini-3.1-flash-image` (`responseModalities: ["IMAGE"]`).
  - The prompt comes from the title, the description (300 characters) and an optional hint (300 characters). It forbids text and logos.
  - The image type is checked by its signature (PNG, JPEG or WebP) and must be 4 MB or less.
  - It is saved to `form.banner`. Any ready-made cover is cleared and the old file is deleted, the same as an upload.
  - The feature uses the plan rule `ai_assistant`, allows 10 images per user per day, and requires editor access.
- **Current state**: the Gemini image models return `429` on the free tier and OpenAI has no credit, so the button shows "not available" until billing is enabled.
- **Alternatives considered**: generating automatically when a survey is created. The spec forbids it (FR-023).
