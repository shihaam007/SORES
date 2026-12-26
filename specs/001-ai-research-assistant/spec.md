# Feature Specification: AI Research Assistant Workflow, Agent Chat and Survey Header Image

**Feature Branch**: `001-ai-research-assistant`

**Created**: 2026-12-27

**Status**: Draft

**Input**: User description: "AI research assistant workflow and survey header image. (1) From the dashboard Research assistant tab, a user enters a research title and clicks "Literature search". The system runs 9 steps: user research title; AI keyword generation (keywords, synonyms, Boolean query); search multiple academic databases (OpenAlex, plus Google Scholar and similar via Gemini with Google Search); collect about 50-100 papers; remove duplicates (DOI or near-identical title) and rank by relevance, citations and recency; select the 10-20 most relevant papers; read abstracts or open-access PDFs; AI research analysis (overview, key findings, methods, research gaps, future directions, per-paper finding/method/gap); output a summary with in-text citations and a complete reference list in APA and IEEE built from paper metadata, never invented. OpenAI is the first AI provider and Gemini the fallback. Progress is shown step by step; results are saved under My research; papers can be saved to My saved papers. Pro plan feature with a daily limit. (2) In the survey (form) builder's Cover image dialog, add a "Generate header image" button that creates a custom AI image for that survey's header from its title, description and an optional style hint. Generation happens only when the user clicks the button, never automatically; the image becomes the form banner like an uploaded image. Follow existing SORES architecture, design system and conventions; English, Somali and Arabic UI."

**Update (2026-12-27)**: "The new chat answer uses LangGraph for the agent; the API in the backend is Gemini." Deliverables requested: spec.md, plan.md, tasks.md, implementation.md and phases.md, with each phase starting when the previous one finishes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Literature search from a research title (Priority: P1)

A student, lecturer or researcher types a research title on the dashboard (in English, Somali or Arabic) and chooses "Literature search". The system turns the title into search terms, looks for papers in several academic sources, gathers 50–100 candidates, removes duplicates, ranks them, keeps the 10–20 most relevant, reads what is available of each (abstract, or the open-access full text when there is no abstract), and writes a short literature review. The review has a summary, key findings, methods used, research gaps and future directions, cites the papers in the text, and ends with a complete reference list. The person sees each of the 9 steps advance while it runs.

**Why this priority**: This is the core value of the feature. It turns hours of searching and reading into one short, reliable starting point for a thesis or proposal.

**Independent Test**: Enter a title such as "Effect of mobile money on small business growth in Mogadishu", start a literature search, and confirm a finished review appears with 10–20 papers, in-text citations that point to listed papers, and a reference list.

**Acceptance Scenarios**:

1. **Given** a signed-in user with the Pro plan on the dashboard, **When** they type a research title and choose "Literature search", **Then** a results page opens and shows the 9 steps advancing one by one until the review is ready.
2. **Given** a finished literature search, **When** the user reads it, **Then** they see the keywords, synonyms and Boolean query used, how many papers were collected, how many remained after removing duplicates, and how many were selected.
3. **Given** a finished literature search, **When** the user reads the analysis, **Then** it has the sections Summary, Key findings, Methods, Research gaps and Future research, written in the user's interface language, and every in-text citation refers to a paper in the selected list.
4. **Given** a finished literature search, **When** the user switches between APA and IEEE, **Then** the in-text citations and the reference list change to that style, and the reference list can be copied in one action.
5. **Given** the dashboard, **When** the user presses the normal send button instead of "Literature search", **Then** the question goes to the regular assistant chat, as before.

---

### User Story 2 - Keep and revisit results (Priority: P2)

A user returns later to a literature search they ran, finds it under My research, and saves individual papers from it to My saved papers.

**Why this priority**: The search is only useful if the work is not lost. It also feeds the existing saved-papers library.

**Independent Test**: Run a search, leave the page, open My research, open the search from the list, and save one paper. Confirm it appears in My saved papers.

**Acceptance Scenarios**:

1. **Given** a user who has run literature searches, **When** they open My research, **Then** they see a list of their searches with title, status (running, done, failed) and paper counts, newest first.
2. **Given** a search still running, **When** the user leaves and comes back, **Then** its progress continues and the list updates its status without a manual refresh.
3. **Given** a finished search, **When** the user chooses "Save" on a paper, **Then** the paper appears in My saved papers.
4. **Given** a search in the list, **When** the user deletes it and confirms, **Then** it disappears from the list. Other users can never see or delete it.

---

### User Story 3 - Generate a survey header image on request (Priority: P3)

While editing a survey, the owner or an editor opens the Cover image dialog and chooses "Generate header image", optionally adding a short style hint (for example "warm colours, rural Somalia"). The system creates a custom picture for that survey from its title, description and the hint, and uses it as the survey's header, like an uploaded image.

**Why this priority**: It improves how surveys look and saves people from hunting for pictures, but surveys already work with ready-made covers and uploads.

**Independent Test**: Open a survey's Cover image dialog, choose "Generate header image", and confirm a new header picture appears at the top of the survey and in the public survey link.

**Acceptance Scenarios**:

1. **Given** an editor in the Cover image dialog, **When** they choose "Generate header image", **Then** a picture made for this survey becomes its header and replaces any previous cover or banner.
2. **Given** a survey being created or edited, **When** the user does not choose "Generate header image", **Then** no image is ever generated.
3. **Given** a style hint entered before generating, **When** the picture is made, **Then** the hint is taken into account.
4. **Given** image generation is not available, **When** the user chooses "Generate header image", **Then** they see a short, clear message, and the existing header stays unchanged.

---

### User Story 4 - Research chat answered by an agent (Priority: P2)

A user asks the assistant a question in the chat (from the dashboard send button or the chat page). An agent answers: it decides whether it can answer directly or should first look up real papers, searches the scholarly catalogue when the question needs evidence, and replies in the user's language. When it uses papers, it names them with their year and a link, and it never invents sources.

**Why this priority**: The chat is the most used part of the assistant. An agent that can look up real papers makes its answers more trustworthy, using the same AI service the backend already has.

**Independent Test**: Ask "What do recent studies say about mobile money and small businesses in East Africa?" and confirm the reply mentions real papers with links. Then ask "Explain a t-test simply" and confirm it answers directly without a search.

**Acceptance Scenarios**:

1. **Given** a signed-in user with the AI assistant in their plan, **When** they ask a question that needs evidence, **Then** the reply cites real papers (title, year, link) found during the answer.
2. **Given** a general question (explain a method, improve a paragraph), **When** the user sends it, **Then** the agent answers directly without searching.
3. **Given** the agent's AI service is unavailable, **When** the user sends a message, **Then** they still get an answer from the existing assistant, or the existing friendly error when no service is available.
4. **Given** a conversation, **When** the user writes in Somali, Arabic or English, **Then** the agent answers in that language.

---

### Edge Cases

- **The primary AI provider has no credit or is down:** the backup provider does the same job without the user noticing. If neither is available, the search ends as "failed" with a short message and a hint to try again.
- **One academic source fails or is over its limit:** the search continues with the others, and the results show that source as "skipped".
- **A source names a paper that cannot be confirmed in a trusted catalogue:** the paper is dropped, so made-up papers never reach the list.
- **Fewer than 10 papers have an abstract:** papers without one fill the selection up to 10, using their open-access full text where available and otherwise only their title and details.
- **No papers are found at all:** the search ends as "failed" with a message suggesting a shorter or broader title.
- **The server restarts during a run:** after 15 minutes the run is shown as "failed (interrupted)" instead of running forever.
- **The AI cites a paper number that does not exist:** that citation is removed.
- **Two different papers have almost the same title** (for example "Part 1" and "Part 2") and different identifiers: both are kept.
- **The daily limit is reached:** the user is told to try again tomorrow, and no new run starts.
- **The title is too short** (under 5 characters): the user is asked for a longer title.
- **Open-access full-text links:** only public web addresses are fetched. Internal or private network addresses are never fetched.
- **The chat agent keeps calling tools:** it stops after at most 3 searches per message and answers with what it has.
- **A generated image comes back unusable** (wrong format or too large): it is rejected and the header is not changed.

## Requirements *(mandatory)*

### Functional Requirements

**Literature search**

- **FR-001**: The dashboard Research assistant tab MUST offer a "Literature search" action next to the normal send action. It starts the 9-step workflow for the typed title.
- **FR-002**: The system MUST accept research titles of 5–400 characters in English, Somali or Arabic.
- **FR-003**: The system MUST generate 5–8 keywords, synonyms, a Boolean query and 2–3 short search phrases from the title, in English, for searching.
- **FR-004**: The system MUST search at least two academic sources at the same time: a scholarly catalogue, and a general scholarly web search (Google Scholar and similar sites).
- **FR-005**: The system MUST collect about 50–100 candidate papers with title, authors, year, venue, identifier (DOI), link, open-access full-text link, abstract and citation count, when available.
- **FR-006**: The system MUST remove duplicates. Papers count as the same when they share a DOI, or when one has no DOI and their titles are nearly identical. Papers with two different DOIs are always kept apart. The sources of merged duplicates MUST be combined.
- **FR-007**: The system MUST rank papers by relevance to the title, citation count and recency.
- **FR-008**: The system MUST select the 10–20 most relevant papers, preferring papers with readable content.
- **FR-009**: The system MUST read each selected paper's abstract. When there is no abstract, it MUST read the beginning of the open-access full text if one is publicly available.
- **FR-010**: The system MUST produce an analysis with Summary, Key findings, Methods, Research gaps and Future research, and a one-line finding, method and gap for every selected paper. All of it MUST be written in the user's interface language (Somali in Latin letters).
- **FR-011**: The analysis MUST cite only the selected papers. Citations to papers that do not exist in the list MUST be removed.
- **FR-012**: The reference list MUST be built from the papers' own details, never written by the AI, and MUST be available in APA 7 and IEEE styles.
- **FR-013**: The system MUST use a primary AI provider and switch to a backup provider automatically when the primary one fails.
- **FR-014**: The results page MUST show the 9 steps with their state (done, in progress, failed, waiting) and update itself while the search runs.
- **FR-015**: The results MUST show which sources were searched, how many papers each returned, and which were skipped.
- **FR-016**: Each search MUST be saved to the user's account and listed under My research, with title, status, counts and date. Users MUST be able to delete their own searches.
- **FR-017**: Users MUST be able to save any selected paper to My saved papers from the results page.
- **FR-018**: Literature search MUST be limited to plans that include the AI assistant (Pro and above, universities and staff), with a configurable daily number of searches per user (default 10).
- **FR-019**: Paper searches made by the workflow MUST count against the person's existing daily paper-search allowance and the site's spending limit.
- **FR-020**: Users MUST only ever see their own literature searches.
- **FR-021**: The results MUST tell the user that the analysis was written by AI and that important facts should be checked in the papers.

**Survey header image**

- **FR-022**: The survey Cover image dialog MUST offer a "Generate header image" action with an optional style hint (up to 300 characters).
- **FR-023**: Generation MUST happen only when the user chooses the action. Creating, editing, publishing or opening a survey MUST never generate an image by itself.
- **FR-024**: The image MUST be based on the survey's title, its description and the optional hint. It MUST contain no text, letters or logos, and MUST be suitable for all audiences.
- **FR-025**: The generated image MUST become the survey's header banner, exactly like an uploaded image: it replaces any previous banner or ready-made cover and shows in the editor and on the public survey link.
- **FR-026**: Only people who can edit the survey MAY generate its header image.
- **FR-027**: Header image generation MUST be limited to plans that include the AI assistant, with a daily number of images per user (default 10).
- **FR-028**: When no image provider is available, the user MUST see a clear message and the current header MUST stay unchanged.

**Research chat agent**

- **FR-031**: Chat replies MUST come from an agent that can either answer directly or search the scholarly catalogue for papers before answering.
- **FR-032**: The agent MUST use the backend's AI service (Gemini). When that service fails, the chat MUST fall back to the existing assistant.
- **FR-033**: The agent MUST search at most 3 times per message, and MUST only cite papers it actually found during that answer.
- **FR-034**: The chat MUST keep its current behaviour: plan rule, language matching, friendly error messages, and the history kept in the browser.

**General**

- **FR-029**: All new screens and messages MUST be available in English, Somali and Arabic (right-to-left), and MUST follow the existing SORES look.
- **FR-030**: AI provider credentials MUST stay on the server and never reach the browser.

### Key Entities

- **Literature search**: one run of the workflow for a person. It holds the title, the interface language, its status (running, done, failed) and current step (1–9), the keywords and Boolean query, papers found per source (and why a source was skipped), counts collected and after removing duplicates, the selected papers, the analysis sections, which AI wrote it, any error, and the date. It belongs to one user.
- **Selected paper** (part of a literature search): number in the list, title, all authors, year, venue, DOI, link, open-access link, citation count, sources it came from, ranking score, the text that was read, the finding/method/gap noted for it, and its APA and IEEE references.
- **Chat turn**: one user message and the agent's reply. The agent's working state (messages, searches made, papers found) exists only while answering; nothing new is stored on the server.
- **Survey header image**: the survey's existing banner image. A generated image is stored in the same place as an uploaded one.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A typical literature search finishes within 2 minutes, and in under 1 minute in most cases.
- **SC-002**: Every finished search lists between 10 and 20 papers when at least 10 relevant papers exist.
- **SC-003**: 100% of in-text citations point to a paper in the selected list, and 100% of references match real papers' details. No invented references.
- **SC-004**: When the primary AI provider is unavailable, at least 95% of searches still finish using the backup provider.
- **SC-005**: Users can find any past literature search from My research within 2 clicks.
- **SC-006**: No survey ever receives a generated image without its editor choosing "Generate header image".
- **SC-007**: A generated header image appears on the survey within 1 minute of the request, when the image service is available.
- **SC-009**: At least 90% of chat questions that ask about published research get a reply citing at least one real paper.
- **SC-010**: Chat replies arrive within 30 seconds in most cases.
- **SC-008**: Every new screen is fully usable in English, Somali and Arabic, including right-to-left layout for Arabic.

## Assumptions

- Users are signed in. Literature search and header images use the same plan rule as the existing AI assistant (Pro and above, universities and staff always).
- The primary AI provider is OpenAI and the backup is Gemini. Gemini with Google Search covers Google Scholar and similar sites. The scholarly catalogue is OpenAlex, which SORES already uses. These are the team's choice, stated in the request.
- A paper suggested by the general web search is kept only when the scholarly catalogue confirms its DOI.
- Reading uses abstracts first. Full text is read only for selected papers that have no abstract and have a public open-access copy, and only the first pages are read.
- Results are kept until the user deletes them. Nothing is shared or published.
- The chat agent's AI service is Gemini, chosen by the team. The existing assistant stays as the fallback, so the chat never breaks when Gemini is unavailable.
- The workflow runs in the background, so leaving the page does not stop it.
- A generated header image follows the existing banner rules: one banner per survey, shown at about 4:1 on the survey.
- At the time of writing, the OpenAI account has no credit and the Gemini account's search and image features need billing. Until then, the backup handles the AI writing, the scholarly web search is skipped, and header image generation shows its "not available" message.
