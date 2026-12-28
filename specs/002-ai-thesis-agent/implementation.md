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

## Run 4: US4 methodology, questionnaire and proposal export (T054–T063)

- **Chapter 3**: the sample size is calculated, not written by the AI (`thesis/agents/methodology.py`).
  - Cochran's formula (95 % confidence, 5 % margin, p = 0.5, n0 = 384.16), with the finite-population correction when the student's details contain a population number (new optional detail `population_size`; a number inside `population` also works).
  - It is recorded once as an agent Decision before Chapter 3 is written; a sample-size decision already present (e.g. the student's) wins. The writer gets an extra methodology rule to use exactly that figure.
- **Questionnaire** (`thesis/agents/questionnaire.py`, job kind `questionnaire`):
  - The writer returns a simple JSON questionnaire from the approved Chapter 3 and the earlier summaries. It is converted to a Forms builder document with fresh ids (unknown types become short text; choice questions with fewer than two choices are dropped), then saved with `forms.services.create_draft_form` (new, additive: validates with `clean_document`, respects the plan's form limit, logs `form.created`).
  - The form stays a **draft** owned by the student. `Thesis.form` is set and a Decision is logged. Form limit reached → the step fails with a clear message and nothing is created.
- **Documents**:
  - `ThesisDocument` model + migration `0004_thesis_document`.
  - `thesis/documents/book.py` assembles the *approved* versions only (proposal = Ch1–3, book = Ch1–5). Markdown becomes paragraphs, lists and tables; `**bold**`; `[Add: …]` stays highlighted.
  - Citations: APA/Harvard become author-date in-text citations (adjacent ones merged: "(Hassan, 2020; Smith & Jones, 2019)"), IEEE keeps `[n]`. Numbers that are not included papers are dropped. The reference list holds only the cited papers.
  - `thesis/documents/docx.py`: stdlib DOCX writer (A4, font/size/spacing/margins from `Thesis.format`, title page, TOC field updated when Word opens, Heading 1/2, numbered sections, tables with captions, page-number footer, hanging-indent references, RTL for Arabic).
  - Job kind `document` (no AI, provider `none`) saves the file under a random name in private media.
- **Endpoints**: `POST …/questionnaire`, `GET/POST …/documents`, `GET …/documents/{id}` (owner only, attachment, `no-store`), `GET …/print?kind=`; `PATCH proposal_status` (only after Ch1–3 are approved) — "approved" moves the stage to `data`. `thesis_out` now includes `form` and `documents`.
- **Frontend**: workspace "Proposal and questionnaire" card (build/download Word, print link, draft questionnaire with a link to the Form Builder, university decision select); `/thesis/[id]/print` with print CSS (A4, thesis font, app chrome hidden, `[Add]` marks highlighted). Texts in en/so/ar.

### Deviations

- Images in the DOCX are not written yet: there are no charts before US5 (Chapter 4). They will be added with the charts.
- The print view is a separate client page in the app layout; print CSS hides the app chrome.

### Checks

- Backend: 504 tests OK on SQLite (18 new: `test_questionnaire.py`, `test_documents.py`), `makemigrations --check` clean.
- Frontend: `tsc` and `eslint` clean, `npm run build` OK.
- Browser (local SQLite servers, fake AI): 23/23 checks — Word file built and downloaded (valid zip, readable filename); questionnaire drafted and opens in the Form Builder as a draft; print view with chapters, APA citations, references, numbered headings and tables, highlighted markers, a 6-page A4 PDF with the app chrome hidden; proposal status "approved" moves the stage to data; Somali at 390 px with no overflow.

### Server steps when merged

- Migration `thesis 0004_thesis_document` runs on deploy (Neon: `manage.py migrate`).
- No new settings or keys.

## Run 5: US5 real data and Chapter Four (T064–T074)

- **Models**: `Dataset` and `AnalysisResult` (migration `0005_datasets`). Data files are stored privately under `thesis/data/` with random names and are never served from /media.
- **Data** (`thesis/analysis/data.py`):
  - Upload CSV (comma, semicolon, tab, pipe; UTF-8/UTF-16/cp1252) or XLSX (first sheet, `forms.importer` helpers), or use the linked form's valid responses (`forms.results.export_table`, saved as a CSV snapshot).
  - Limits: 10 MB, 20,000 rows, 200 columns. The first row must hold the column names.
  - Each column gets a detected type (number / category / text / empty) and a suggested role. Names, phones, emails and IDs are detected (by column name and by values) as `identifier`: never analysed, masked in the preview, never sent to an AI service. Free-text columns (e.g. "Comments") are left out.
  - Problems are listed: empty or mostly blank columns, duplicate names, non-numbers in number columns, personal information, few rows.
- **Statistics** (`thesis/analysis/stats.py`, pure Python): frequencies, descriptives, chi-square (+ Cramér's V), Welch t-test, one-way ANOVA (+ eta²), Pearson, simple regression, Cronbach's alpha. p-values come from the incomplete gamma/beta functions. Every test checks its conditions (expected counts, group sizes, variance) and is otherwise skipped with a reason.
- **Plan** (`thesis/analysis/plan.py`): the response rate (from the sample-size decision), frequency tables with charts, descriptives, Likert item means and reliability, then independent × dependent tests chosen by type (chi-square + cross-tabulation, t-test/ANOVA + group means, Pearson + regression), and a table of tests that could not be run. All numbers are formatted once, here.
- **Charts** (`thesis/analysis/charts.py`): SVG (bars in one colour with count and percent labels; pies for ≤4 answers in the reference categorical palette with a 2px gap and a legend) and a pure-Python PNG for the Word file (numbered categories plus values, since there is no font).
- **Job** `analysis` (no AI): computes, saves the result, confirms the dataset and moves the thesis to Chapter 4. New results mark an approved Chapter 4/5 as outdated.
- **Chapter 4 writer**: gets the computed tables as text (labels "Table 4.n", "Figure 4.n"), never the raw rows. Each section returns the ids of the tables and figures it presents; any table not placed goes to the findings (the response table to the response-rate section). `integrity.guard_numbers` replaces every number that is not in the computed tables with `[Add: number from the tables]`. Table/figure/chapter references, years and the whole numbers 0–10 are kept. The count of removed numbers is logged as a decision.
- **Endpoints**: `GET/POST …/datasets`, `GET/DELETE …/datasets/{did}` (a confirmed dataset cannot be deleted), `PUT …/datasets/{did}/mapping` → 202 analysis job, `GET …/analysis`, `GET …/figures/{fid}.svg|png` (owner only, SVG with a restrictive CSP).
- **Frontend**: `/thesis/[id]/data` (source choice, upload, problems, DataMapper for roles and labels, masked preview, results with tables and charts, "Write Chapter 4"). A data card in the workspace. The chapter editor shows each Chapter 4 section's computed tables and charts under the text. Texts are in en/so/ar.

### Deviations

- Tests are chosen from the column roles the student confirms (independent/dependent), not parsed from the free text of Chapter 3. The roles screen explains what to choose.
- Table titles, column headers and data-problem messages are written by the server in English for every thesis language. They should follow the thesis language (so/ar) before the book export (US6).
- Charts in the Word file (PNG embedding) and Chapter 4 tables in `book.assemble` come with the thesis book (US6), the first document that contains Chapter 4.

### Checks

- Backend: 526 tests OK on SQLite (22 new: `test_stats.py` against textbook values and closed forms, `test_data.py` for reading, limits, identifiers, form responses, the plan against an independent calculation, the number guard, the API and Chapter 4), `makemigrations --check` clean.
- Frontend: `tsc` and `eslint` clean, `npm run build` OK.
- Browser (local SQLite servers, fake AI): 20/20 checks, no console errors.
  - Data: upload fixture (20 × 10), personal information flagged and masked, roles set, analysis run, response rate 80.0%, frequency, t-test/ANOVA and reliability tables, charts load, no personal data in the results.
  - Chapter 4: written with the invented "87.5%" removed and marked, computed tables shown in the editor.
  - Somali at 390 px with no page overflow.

### Server steps when merged

- Migration `thesis 0005_datasets` runs on deploy (Neon: `manage.py migrate`).
- No new settings or keys.

## Run 6: US6 Chapter Five and the thesis book (T079–T082)

### What was built

- **Thesis language for computed results** (`thesis/analysis/words.py`): table titles, column headers, notes, results, skip reasons and data-problem messages in en/so/ar. `stats.py` returns a skip code (`out["skip"]`), and `plan.py` / `data.detect` translate it. Captions are "Table 4.n" / "Shaxda 4.n" / "الجدول 4.n". Numbers stay in Western digits, so the number guard is unchanged. This closes the Run 5 deviation.
- **Chapter 5 writer**: gets the computed results and the approved Chapter 4 text. It summarises the findings objective by objective, then gives conclusions, recommendations and further research, and adds nothing new. The number guard also applies to Chapter 5.
- **Abstract**: `writer.abstract` writes up to 300 words from the approved chapters, using only numbers from the computed results and no citations. The book job writes it and saves it in `Thesis.abstract` (migration `0006_thesis_abstract`). When no AI answers, the last abstract stays, or the book shows an `[Add: abstract]` marker.
- **Book assembly** (`book.assemble(thesis, "book")`), in this order:
  - title page
  - declaration and approval placeholders (en/so/ar, with marks where the student must check the wording or sign)
  - abstract
  - table of contents
  - list of tables and list of figures
  - Chapters 1–5 (approved versions only), with Chapter 4's computed tables and figures placed where the chapter put them
  - references
  - Appendix A, the questionnaire from the linked SORES form (numbered questions with choices, scales and grids)
- **Table numbering**: every table carries a label. Tables written in the chapter text are numbered within their chapter (the proposal now shows "Table 1.1"). In Chapter 4 they are numbered after the computed tables.
- **Word file** (`docx.py`): charts are embedded as PNG (`word/media/imageN.png`, image relationships, inline drawing 6 in wide). It also has front-matter pages, the lists of tables and figures, and the appendices.
- **Book stage**: building the book moves the thesis to `complete`. Its status stays active, so a chapter can still be edited, approved again and the book rebuilt.
- **Frontend**:
  - Workspace book card: the list of chapters still missing approval (with links; outdated chapters are flagged), then create, download (`…-thesis.docx`) and print.
  - The print view supports `kind=book`: front pages, lists, charts loaded with the student's session, and appendices.
  - The bold "Total" row is now the last row of frequency tables, so it works in every language.
  - Texts are in en/so/ar, plus the job step "abstract".

### Deviations

- The declaration and approval pages are generic placeholders marked for the student to check against the university template. They are not taken from the uploaded guideline.
- Lists of tables and figures are static lists of captions, without page numbers. The table of contents is a Word field filled when the file opens.

### Checks

- Backend: 537 tests OK on SQLite, `makemigrations --check` clean. The 11 new tests are in `test_book.py`:
  - book structure, Somali words, Word images, the PNG header
  - Chapter 5 number guard
  - the book gate, building the abstract and completing the thesis, the book without AI, owner only
- Frontend: `tsc` and `eslint` clean, `npm run build` OK.
- Browser (local SQLite servers, fake AI): 24/24 checks, no console errors.
  - Missing-approval list, then Chapter 5 written (invented "64.2%" removed) and approved.
  - Book built: stage `complete`, Word download with an embedded chart.
  - Print view: declaration, approval, abstract (invented number and citation removed), lists, captions, chart, appendix questionnaire.
  - Somali at 390 px with no page overflow.

### Server steps when merged

- Migration `thesis 0006_thesis_abstract` runs on deploy (Neon: `manage.py migrate`).
- No new settings or keys.

## Run 7: US7 versions and resuming a thesis (T075–T078)

### What was built

- **Endpoints**:
  - `GET …/chapters/{n}/versions`: newest first, with `is_current`, `is_approved` and word counts, but no text.
  - `GET …/chapters/{n}/versions/{v}`: one whole version, for comparing.
  - `POST …/chapters/{n}/versions/{v}/restore`: copies the version into a new draft (origin `restore`, instruction "Restored from version v"). The approved version and every old version stay unchanged. Restoring is refused while a job runs, and restoring the current draft returns 409 `already_current`. The restore is logged as a decision.
- **Outdated flags**: approving a restored version is a re-approval, so later approved chapters are marked outdated (same rule as any re-approval).
- **Frontend**:
  - `VersionList` on the chapter page: tags for the current draft and the approved version, origin, date, words and the instruction. **Compare** shows the chosen version beside the current draft, section by section: changed sections side by side, unchanged ones labelled. **Restore** asks for confirmation first.
  - Workspace "Continue where you left off" card: the one next step (review a draft, choose papers, add data, write the next chapter or create the book), a note while the agent is working, the last change date, and a warning listing outdated chapters with links. The decisions log (add/delete), papers count and guideline were already in the right panel (US2/US3).
  - Texts are in en/so/ar.

### Deviations

- The comparison is section by section, not word by word: a changed section shows both texts side by side.

### Checks

- Backend: 543 tests OK on SQLite, `makemigrations --check` clean. The 6 new tests are in `test_versions.py`:
  - list and flags, opening one version, restore
  - outdated after re-approval, refused while a job runs and for other users
  - resuming from a new session
- Frontend: `tsc` and `eslint` clean, `npm run build` OK.
- Browser (local SQLite servers): 13/13 checks, no console errors.
  - Resume card, then the version list, compare and restore (approved version unchanged), then approve: chapter 2 is flagged outdated on the workspace.
  - Somali at 390 px with no page overflow (version buttons wrap below the details on small screens).

### Server steps when merged

- No migrations, settings or keys.

## Run 8: Polish (T083–T088, T090)

### What was built

- **T083 Admin usage and cost**: `GET admin/thesis/usage?days=7|30|90|365` (Super Admin only). It returns:
  - AI steps, failed steps, tokens in and out, and the estimated cost
  - totals, then by provider, by step, by person (top 25) and by thesis (top 25)
  - the models in use

  The cost uses `THESIS_COST_*` (USD per million tokens, per provider). When they are not set, the page shows tokens only, with a hint, rather than guessing prices. The "AI usage and cost" section is on `/admin/thesis`, with step and stage names in en/so/ar.
- **T084 Texts and RTL**:
  - Every key exists in en/so/ar (THESIS_TEXT 108, WORK_TEXT 299; checked by a script that compares nested keys). There is no hardcoded interface text in the thesis pages.
  - Agent notes in the decisions log carry a `code` and `args` (migration `0007_decision_codes`) and are shown in the reader's language. The English `text` stays as context for the writer. A student's own decision has no code.
- **T085 Mobile 390 px**: every `/thesis` page, in Arabic and Somali, has no page overflow and no element past the screen edge. The print view's wide tables now scroll inside their own box on screen and print in full.
- **T086** `test_flow.py`: one thesis through the API, from intake to research, Chapters 1–3, questionnaire, proposal, university approval, data, Chapters 4–5 and the book. The AI and registries are mocked. It checks the stage after each step, the abstract, tokens recorded, and the book's chapters, appendix and embedded chart.

### Checks

- **T087**: backend 550 tests OK on SQLite (including the billing and forms suites), `makemigrations --check` clean, `tsc` and `eslint` clean, `npm run build` OK.
- **T088** (local SQLite servers, fake AI): the browser scripts of every phase were run against the merged code.

  | Script | What it covers | Result |
  |---|---|---|
  | thesis.mjs | scenarios 1, 2, 9: locked, purchase, grant, revoke, read-only | 16/16 |
  | thesis2.mjs | scenario 3: Chapter 1 gate | 22/22 |
  | thesis3.mjs | scenarios 4–5: research, DOI, Chapter 2 | 20/20 |
  | thesis4.mjs | scenario 6: questionnaire, proposal | 23/23 |
  | thesis5.mjs | scenario 7: data | 20/20 |
  | thesis6.mjs | scenario 8: book | 24/24 |
  | thesis7.mjs | versions | 13/13 |
  | thesis_rtl.mjs | RTL, 390 px, admin usage | 35/35 |

  The scripts were updated where the interface had moved on since they were written (the Resume card adds a second link, the US2 notes are gone). The only console errors come from refusals the tests trigger on purpose (409 Chapter 2 locked, 400 unknown DOI, 401 from a script's own fetch).

### T089: AI cost on real theses (2026-12-28)

Three theses were run through the API with the real keys, real registries (OpenAlex, Semantic Scholar, Crossref) and the survey fixture as data, on a scratch SQLite database (never Neon). Every provider call was logged with its tokens.

- **Thesis 1** (English, bachelor): complete, intake to thesis book, in 19 minutes. There were 78 successful AI calls, with 294,499 tokens in and 31,338 out.
- **Thesis 2** (Somali, bachelor) and **thesis 3** (Arabic, master's): stopped at Chapter 3 when the Gemini key ran out of its daily free-tier quota (see below).

**Tokens per step**, from thesis 1. Chapter 3 includes 3 failed tries before the one that worked; a failed try still spends the tokens of the sections it wrote.

| Step | Calls | Tokens in | Tokens out |
|---|---|---|---|
| Chapter 1 | 9 | 9,716 | 2,649 |
| Research | 2 | 5,420 | 907 |
| Chapter 2 | 10 | 35,976 | 4,465 |
| Chapter 3 | 32 | 135,623 | 9,954 |
| Questionnaire | 1 | 6,464 | 1,861 |
| Chapter 4 | 8 | 38,640 | 3,834 |
| Chapter 5 | 6 | 41,354 | 2,271 |
| Book (abstract, summaries) | 10 | 21,306 | 5,397 |

Theses 2 and 3 used about the same per step as thesis 1. Somali and Arabic write more output tokens: Chapters 2 and 3 took 17,000–26,000 tokens out, against 14,000 in English.

**Cost per thesis.** Prices are per million tokens:
- `gpt-5.4-mini`: $0.75 in, $4.50 out
- `gemini-3.5-flash-lite`: $0.30 in, $2.50 out

| | Gemini writes (now) | OpenAI writes |
|---|---|---|
| One complete thesis, with retries | about **$0.17** | about **$0.36** |
| With a few regenerations, allowing a margin | under $0.50 | under $1.00 |

The AI cost is under 2–3% of the $30 price. `THESIS_TOKEN_BUDGET` (2,000,000) allows about 6 times a full thesis. The money actually spent in this run was **$0**:
- OpenAI refused every call (429 `insufficient_quota`: the account has no credit).
- The Gemini key is on the free tier.

**Findings**

1. **OpenAI has no credit.** Every writer call fell back to Gemini. The server has no `OPENAI_API_KEY` at all, so on sores.so Gemini writes everything.
2. **Gemini is on the free tier:** 500 requests per day per model, per project. This one run used the day's quota of both `gemini-3.5-flash-lite` and `gemini-flash-lite-latest`.
   - A full thesis is about 80 requests, so the free tier allows about 6 theses a day for the whole site.
   - The quota is shared with the research library (`research/literature.py`), which uses the same models.
   - The server uses the same key (same SHA-256 prefix), so until the quota resets (midnight Pacific time), those two features on sores.so get 429.
   - Creator Studio uses `gemini-3.1-flash-lite`, which has its own quota.
3. **Gemini 503s.** Gemini often answered 503 (busy), so Chapters 2 and 3 needed 3–4 tries. Commit e1463f5 now waits 4 and 10 seconds before giving up on a model. It also treats a dropped connection (`RemoteDisconnected`) as a retry instead of a crash.

**Recommended server settings**
- Put the Gemini project on a paid tier (billing on).
- Optionally, add OpenAI credit and set `OPENAI_API_KEY` on the server so the writer is OpenAI with Gemini as the fallback.
- Then set the price variables for the admin cost page:
  - `THESIS_COST_GEMINI_IN=0.30`, `THESIS_COST_GEMINI_OUT=2.50`
  - `THESIS_COST_OPENAI_IN=0.75`, `THESIS_COST_OPENAI_OUT=4.50`

## Server steps (T090)

Environment variables, all in `backend.env` on the server. Values are never committed or printed.

| Variable | Needed | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | yes (writer) | Writer agent; Gemini takes over when it fails. |
| `GEMINI_API_KEY` | yes (researcher) | Research agent; OpenAI takes over when it fails. |
| `SEMANTIC_SCHOLAR_API_KEY` | optional | Higher Semantic Scholar rate limit. |
| `OPENALEX_API_KEY` | optional | Already used by the research library. |
| `THESIS_OPENAI_MODEL`, `THESIS_GEMINI_MODEL` | optional | Override `OPENAI_MODEL` / `GEMINI_MODEL` for the thesis agent. |
| `THESIS_AGENT_PRICE` (30.00), `THESIS_AGENT_CURRENCY` (USD) | optional | The price, set only on the server. |
| `THESIS_MAX_ACTIVE` (3), `THESIS_JOBS_PER_DAY` (30), `THESIS_TOKEN_BUDGET` (2000000) | optional | Limits per person and per thesis. |
| `THESIS_COST_OPENAI_IN/OUT`, `THESIS_COST_GEMINI_IN/OUT` | optional | Provider prices (USD per million tokens) for the admin cost estimate. |

Migrations run on deploy (`docker compose` backend start). On Neon, run `manage.py migrate` after each merge. The thesis migrations, in order:

- `0001`–`0003` (access, theses, research)
- `0004` (documents)
- `0005_datasets`
- `0006_thesis_abstract`
- `0007_decision_codes`

Uploaded guidelines, datasets and Word files are stored under `MEDIA_ROOT` / the configured storage. They belong to their owner and are served only through owner-checked endpoints.
