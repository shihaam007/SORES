# Feature Specification: AI Thesis Agent

**Feature Branch**: `feature/ai-thesis-agent`

**Created**: 2026-12-27

**Status**: Draft

**Input**: User description: "AI Thesis Agent: a separate paid feature ($30) in SORES that guides a
student through the whole thesis, chapter by chapter with an approval gate after each, using one AI
service for academic writing and analysis and another for finding real, verifiable papers in free
academic sources. Never fabricate data, results, citations or references."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Unlock the Thesis Agent (Priority: P1)

Every signed-in person sees "AI Thesis Agent" in the sidebar. Without access it shows a lock and the
$30 price; opening it leads to a page that explains the feature and lets them pay. After a confirmed
payment, or when a Super Admin grants access, the agent opens. A Super Admin can grant or revoke any
person's access at any time, whatever their plan or payment.

**Why this priority**: Without access control nothing else can be sold or protected; it is also the
smallest slice that can ship on its own (a locked entry plus checkout plus admin grant).

**Independent Test**: As a new user, open the entry and see the lock and price; try every Thesis
Agent action directly and get "no access"; pay (or have an admin grant access) and see it open;
admin revokes access and the actions are refused again.

**Acceptance Scenarios**:

1. **Given** a signed-in user without access, **When** they view the sidebar, **Then** "AI Thesis
   Agent" is shown with a lock icon and "$30".
2. **Given** a user without access, **When** they call any Thesis Agent action directly (not via
   the interface), **Then** the request is refused with a clear "access required" result.
3. **Given** a user who completes the $30 checkout and the payment is confirmed, **When** they open
   the agent, **Then** it opens without further steps and stays unlocked on every later visit.
4. **Given** a Super Admin on a user's admin page, **When** they grant access with an optional note,
   **Then** the user gets access immediately without paying, and the action is recorded in the audit log.
5. **Given** a user with access (paid or granted), **When** a Super Admin revokes it, **Then** the
   user's next action is refused, and their existing theses stay stored and become read-only.

---

### User Story 2 - Start a thesis and approve Chapter One (Priority: P1)

The student enters the research title, field, level (e.g. bachelor, master), language, university
and its formatting/structure requirements, and other details (study area, population, supervisor
notes). The agent writes a Chapter One draft (background, problem statement, objectives, research
questions, significance, scope, limitations, definitions). The student reads it, edits it,
regenerates any single section with an instruction ("make the problem statement more specific"),
and approves it. Only then does Chapter Two unlock.

**Why this priority**: This is the core loop (intake → draft → review → approve) that every later
chapter repeats; together with Story 1 it is a usable MVP.

**Independent Test**: Create a thesis, generate Chapter One, edit one section by hand, regenerate
another, approve, and confirm that Chapter Two becomes available only after approval.

**Acceptance Scenarios**:

1. **Given** a user with access, **When** they submit the intake form with a title, **Then** a
   thesis is created at stage "Chapter One" and a draft is generated.
2. **Given** a Chapter One draft, **When** the student regenerates one section with an instruction,
   **Then** only that section changes and the previous text is kept as an earlier version.
3. **Given** an unapproved Chapter One, **When** the student tries to start Chapter Two (via the
   interface or directly), **Then** it is refused with "approve Chapter One first".
4. **Given** the student approves Chapter One, **Then** the approved text is frozen as the approved
   version, the stage moves to Chapter Two, and later edits create a new draft that needs approval again.

---

### User Story 3 - Literature review from real papers (Priority: P1)

The research agent searches free academic sources for papers related to the title and objectives,
collecting title, authors, year, venue, abstract, DOI and a link for each, and the open full text
only where it is legally free. Every paper is checked against a registry (DOI or source ID) before
it is kept. The student sees the list, can remove papers or add papers by DOI, then the writing agent
produces Chapter Two (literature review, theoretical/conceptual framework, empirical review, gap)
citing only those papers. The reference list is built from the stored metadata, not written by the AI.

**Why this priority**: The literature review is the chapter most at risk of invented references;
verified sources are the feature's main promise.

**Independent Test**: Run the search on a known title, confirm every paper opens at its DOI/source
link, generate Chapter Two, and confirm every in-text citation maps to a stored paper and every
stored, cited paper appears in the reference list.

**Acceptance Scenarios**:

1. **Given** an approved Chapter One, **When** the student starts the research step, **Then** the
   agent shows found papers with title, authors, year, abstract (when available), DOI or source link,
   and which source found them.
2. **Given** a paper suggested by the research agent that no registry can confirm, **Then** it is
   discarded and never shown or cited.
3. **Given** the student removes a paper, **When** Chapter Two is (re)generated, **Then** that paper
   is not cited.
4. **Given** a Chapter Two draft, **Then** every citation refers to a stored paper and the reference
   list is formatted in the thesis's citation style (APA 7 by default).

---

### User Story 4 - Methodology, questionnaire and proposal (Priority: P2)

After Chapter Two is approved, the agent writes Chapter Three (design, population, sampling and
sample size, instruments, validity/reliability, data collection, analysis plan, ethics). If the
method needs a questionnaire, the student can ask the agent to draft one; it is created as a normal
SORES form (in draft) owned by the student, which they review and publish themselves. The student
can then download Chapters One–Three as a formatted research proposal for their university, and
record whether the proposal was approved.

**Why this priority**: Needed to reach data collection, but only after the writing loop is proven.

**Independent Test**: Approve Chapters One and Two, generate and approve Chapter Three, create the
questionnaire, open it in Forms as a draft, and download the proposal document.

**Acceptance Scenarios**:

1. **Given** an approved Chapter Three that calls for a survey, **When** the student asks for a
   questionnaire, **Then** a draft form with sections and questions matching the objectives appears
   in their Forms list, linked to the thesis, and nothing is published automatically.
2. **Given** Chapters One–Three approved, **When** the student downloads the proposal, **Then** they
   get one formatted document with a title page, table of contents, the three chapters and references.
3. **Given** a proposal not yet marked approved by the university, **Then** the data step shows a
   reminder but is not blocked (the student decides when to collect data).

---

### User Story 5 - Analyse real data and write Chapter Four (Priority: P2)

The student brings in the real collected data: either from the linked SORES form's responses or by
uploading a spreadsheet (CSV/Excel). The system checks the file, shows the columns and number of rows,
and asks the student to confirm which column answers which question/variable. Statistics are computed
from the actual data (frequencies, percentages, means, standard deviations, cross-tabulations and
the tests named in the analysis plan when the data allow). Chapter Four presents these real tables
and charts, and the writing agent explains them without inventing or changing any number.

**Why this priority**: High value, but depends on Stories 1–4 and on real collected data.

**Independent Test**: Upload a known dataset, check that every number in the tables matches an
independent calculation, and that the narrative quotes only numbers present in the tables.

**Acceptance Scenarios**:

1. **Given** an uploaded file, **Then** the student sees its columns, row count and any problems
   (empty columns, unreadable rows) before analysis.
2. **Given** confirmed data, **When** Chapter Four is generated, **Then** every table and chart is
   computed from that data, and the narrative contains no figure that is not in a table.
3. **Given** no data has been provided, **Then** Chapter Four cannot be generated, and the agent
   never produces example or made-up results.

---

### User Story 6 - Chapter Five and the Thesis Book (Priority: P3)

After Chapter Four is approved, the agent writes Chapter Five (summary of findings, conclusions,
recommendations, suggestions for further research) based only on the approved chapters. When all
five chapters are approved, the student generates the Thesis Book: title page, declaration and
approval placeholders, abstract, table of contents, lists of tables and figures, the five chapters,
references and appendices (e.g. the questionnaire), formatted to the university's stated rules.

**Why this priority**: The final deliverable, reachable only after all other stories.

**Independent Test**: With five approved chapters, generate the book and check structure, numbering,
headings, tables, figures, references and appendices in the downloaded document.

**Acceptance Scenarios**:

1. **Given** five approved chapters, **When** the student generates the Thesis Book, **Then** they
   can download a single document in the agreed format containing all parts in order.
2. **Given** any chapter not approved, **Then** the Thesis Book cannot be generated, and the page
   lists which chapters still need approval.

---

### User Story 7 - Continue later, history and versions (Priority: P2)

A student can leave at any point and return to see their theses, the current stage, approved
chapters, drafts, decisions, papers and data. Each chapter keeps its version history; the student
can view, compare and restore an earlier version as a new draft.

**Why this priority**: A thesis takes months; losing progress would make the feature unusable.

**Independent Test**: Work up to Chapter Two, sign out, sign in on another device, continue from the
same point, and restore an earlier Chapter One version as a new draft.

**Acceptance Scenarios**:

1. **Given** a thesis in progress, **When** the student returns later, **Then** they land on its
   current stage with all drafts, approvals and papers intact.
2. **Given** a chapter with several versions, **When** the student restores an older one, **Then** it
   becomes the current draft and the approved version is unchanged until they approve again.

### Edge Cases

- An AI service is down, out of credit or slow: the step fails with a clear message, nothing
  half-written is saved as a draft, and the student can retry; the other service is used as a
  fallback only for tasks it is allowed to do (writing falls back; paper discovery never accepts
  unverified results).
- Very few or no papers found: the student is told, can broaden keywords or add papers by DOI;
  Chapter Two is not generated from fewer than a minimum number of verified papers (default 5).
- A paper's full text is behind a paywall: only its metadata and abstract are used.
- The uploaded data file is too large, has no header row, mixed types or personal identifiers: it is
  refused or the student is warned; identifiers are not sent to AI services.
- Data is too small or unsuitable for a planned test: the test is skipped and the chapter says so
  instead of reporting it.
- The student changes an approved earlier chapter: later chapters are flagged "may be out of date"
  but not deleted.
- Two tabs act at once (e.g. approve while regenerating): only one generation per thesis runs at a
  time; the second is refused with "already working".
- Access is revoked mid-generation: the running step finishes, but no new step can start.
- Payment confirmed twice or refunded: access is granted once; a refund or chargeback lets an admin
  revoke access manually.
- The student reaches the AI usage allowance: they are told how much remains and when it resets.

## Requirements *(mandatory)*

### Functional Requirements

**Access and payment**

- **FR-001**: The sidebar MUST show "AI Thesis Agent" to every signed-in, non-admin user; without
  access it MUST show a lock and the price ($30, read from configuration).
- **FR-002**: The system MUST grant access when a $30 payment for the Thesis Agent is confirmed by
  the payment provider or recorded and approved by a Super Admin, using the existing SORES checkout
  methods and payment rules (amount set by the server, never by the browser).
- **FR-003**: Access MUST be a one-time purchase per account that does not expire, independent of
  the person's subscription plan.
- **FR-004**: A Super Admin MUST be able to grant and revoke Thesis Agent access for any user, with a
  reason, regardless of payment; every grant, revoke and purchase MUST be written to the audit log.
- **FR-005**: Every Thesis Agent action MUST check access on the server; users without access MUST
  be refused even if they call actions directly.
- **FR-006**: Super Admins MUST be able to see who has access, how they got it (paid / granted), and
  when.

**Thesis workspace and workflow**

- **FR-007**: A user with access MUST be able to create theses with: title, field, academic level,
  language (English, Somali or Arabic), university, required structure/formatting rules (free text
  and/or uploaded guideline file), citation style (default APA 7), and optional study area,
  population and supervisor notes.
- **FR-008**: Each thesis MUST track its stage: intake → Ch1 → research → Ch2 → Ch3 → questionnaire
  (optional) → proposal → data → Ch4 → Ch5 → book → complete.
- **FR-009**: The system MUST NOT generate a chapter until the previous chapter is approved, enforced
  on the server.
- **FR-010**: Each chapter MUST be made of named sections that can be edited by hand or regenerated
  individually with an optional instruction.
- **FR-011**: Every save or regeneration MUST create a new version; the student MUST be able to view
  versions and restore one as the current draft.
- **FR-012**: Approving a chapter MUST freeze that version as "approved"; editing afterwards MUST
  create a new draft and mark later chapters as possibly out of date.
- **FR-013**: The agent MUST keep a record of decisions (e.g. chosen design, sample size, removed
  papers, instructions given) and use them as context in later chapters.
- **FR-014**: Long-running steps MUST run in the background with visible progress; the student MAY
  leave and return; only one generation per thesis MUST run at a time.

**Research and integrity**

- **FR-015**: Paper discovery MUST use free academic sources only (OpenAlex, Semantic Scholar,
  Crossref), with AI help limited to forming search queries and ranking relevance.
- **FR-016**: Every stored paper MUST have a verifiable identifier (DOI or source ID) and source link,
  and MUST be confirmed by at least one registry; anything unconfirmed MUST be discarded.
- **FR-017**: Full text MUST be retrieved only from open-access locations reported by the sources;
  paywalled content MUST NOT be fetched.
- **FR-018**: Chapters MUST cite only stored papers; citations to unknown papers MUST be removed
  before saving, and reference lists MUST be generated from stored metadata in the chosen style.
- **FR-019**: The student MUST be able to remove papers and add papers by DOI (verified the same way).
- **FR-020**: The system MUST NOT produce made-up data, results, statistics, quotations, citations or
  references; Chapter Four MUST NOT be generated without real data.

**Questionnaire, data and analysis**

- **FR-021**: On request after Chapter Three is approved, the agent MUST create a draft SORES form
  owned by the student and linked to the thesis; it MUST NOT be published automatically.
- **FR-022**: The student MUST be able to provide data from the linked form's responses or by
  uploading CSV/Excel (size and row limits documented), confirm the column-to-variable mapping, and
  see validation problems before analysis.
- **FR-023**: All statistics, tables and charts in Chapter Four MUST be calculated by the system from
  the provided data; the writing AI MUST receive the computed results, not the raw personal data,
  and MUST NOT introduce numbers that are not in those results.

**Documents**

- **FR-024**: The student MUST be able to download a proposal (Chapters 1–3) and, when all chapters
  are approved, the Thesis Book, as an editable document (Word) and as PDF.
- **FR-025**: Documents MUST include title page, table of contents, numbered headings, lists of
  tables and figures, references and appendices, following the thesis's formatting settings.

**Usage, privacy and limits**

- **FR-026**: AI usage MUST be limited per user (generations per day and per thesis, number of
  active theses) with clear messages when a limit is reached; limits MUST be configurable by admins.
- **FR-027**: Theses, drafts and data MUST be visible only to their owner (and Super Admins for
  support); a thesis MUST NOT be published to the Library unless the owner submits it through the
  existing publication flow.
- **FR-028**: All Thesis Agent screens and messages MUST be available in English, Somali and Arabic
  (with right-to-left layout for Arabic).
- **FR-029**: The feature MUST be added without changing the behaviour of existing features, apart
  from a new sidebar entry, new admin controls, a new checkout product, and creating draft forms on request.

### Key Entities

- **Thesis Access**: one per user who has access; how it was obtained (purchase / admin grant),
  linked payment, granted/revoked by and when, reason, active flag.
- **Thesis**: owned by a user; title, field, level, language, university, formatting and citation
  settings, stage, status (active / completed / archived), linked form, proposal status.
- **Chapter**: one per chapter number per thesis; status (locked / drafting / draft / approved /
  outdated), current draft version, approved version.
- **Chapter Version**: the full content of a chapter at a point in time (sections), who/what made it
  (student edit, AI generation with instruction), created date.
- **Source Paper**: a verified paper attached to a thesis; identifiers (DOI, OpenAlex/Semantic
  Scholar ID), title, authors, year, venue, abstract, links, open-access flag, which source found it,
  included/removed by the student.
- **Decision**: a short record of a choice or instruction that later steps must respect.
- **Dataset**: the data for Chapter Four; origin (linked form / upload), file metadata, columns and
  their mapping to variables, validation summary; and the computed **Analysis Results** (tables,
  charts, tests) that Chapter Four is written from.
- **Generation Job**: one background AI step; type, status, progress, provider used, token usage and
  cost estimate, error message.
- **Thesis Document**: a generated proposal or Thesis Book file with its format and the chapter
  versions it was built from.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of Thesis Agent actions by users without access are refused (verified by tests
  covering every action).
- **SC-002**: 100% of references in any generated chapter or document resolve to a stored paper
  with a working DOI or source link; zero invented references in a review of 20 generated chapters.
- **SC-003**: 100% of numbers in Chapter Four tables match an independent calculation on the same
  data, and no narrative number is absent from the tables.
- **SC-004**: A student can go from intake to an approved Chapter One in under 15 minutes.
- **SC-005**: A typical chapter draft is ready within 3 minutes; the student sees progress the
  whole time and can leave and return.
- **SC-006**: A student who returns after any interruption finds 100% of approved chapters, drafts,
  papers and data intact.
- **SC-007**: A Super Admin can grant or revoke access in under 1 minute, effective on the user's
  next action.
- **SC-008**: Average AI cost per completed thesis stays below a set share of the $30 price
  (target: under $6), measured from recorded usage.

## Assumptions

- "$30" is a one-time payment per account that unlocks the agent permanently (not per thesis, not
  monthly); each account may have up to 3 active theses (configurable). This is the default chosen
  because the request gives a single price without a period.
- Payment reuses the existing SORES checkout (WaafiPay wallets/card and admin-confirmed bank/cash).
- Super Admins already have unlimited access to all features and are not shown the locked entry.
- University members get no automatic access; the Super Admin can grant it.
- OpenAI is the main writing and analysis service; Gemini is the research helper (query building,
  relevance ranking) while the free registries remain the source of truth for every paper. If one
  service is unavailable, writing may fall back to the other; paper verification never depends on AI.
- Students are responsible for academic honesty and their university's AI policy; the documents
  carry no claim that the work was not AI-assisted, and the interface reminds students to review
  and edit every chapter.
- Statistical analysis covers descriptive statistics and common tests (chi-square, t-test, ANOVA,
  correlation, simple regression); advanced models (e.g. SEM) are out of scope for v1.
- Data collection itself uses the existing Forms feature and its quotas.
