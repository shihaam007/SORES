# Data Model: AI Thesis Agent

All new tables live in the `thesis` app (UUID primary keys, `TimeStampedModel` created/updated
times, like the rest of SORES). One change touches `billing.Payment` (see the end of this file).

```text
User 1──0..1 ThesisAccess ──0..1 billing.Payment (product=thesis_agent)
User 1──* Thesis 1──* Chapter 1──* ChapterVersion
              │ 1──* SourcePaper
              │ 1──* Decision
              │ 1──* Dataset 1──0..1 AnalysisResult
              │ 1──* GenerationJob
              │ 1──* ThesisDocument
              └──0..1 forms.Form (questionnaire)
```

## ThesisAccess

| Field | Type | Notes |
|-------|------|-------|
| user | OneToOne → User | unique |
| source | `purchase` \| `grant` | how it was obtained (latest) |
| active | bool, indexed | false after revoke |
| payment | FK → billing.Payment, null | set for purchases |
| granted_by / revoked_by | FK → User, null | Super Admin |
| granted_at / revoked_at | datetime, null | |
| reason | text ≤ 500 | admin note |

Rules: a confirmed payment creates or reactivates the row (`source=purchase`) once, idempotently.
Grant/revoke are audited with `accounts.audit.log_action` (`thesis.access.grant` / `.revoke` / `.purchase`).

## Thesis

| Field | Type | Notes |
|-------|------|-------|
| owner | FK → User | owner-only access |
| title | char 300 | required |
| field, level | char | level: `diploma` \| `bachelor` \| `master` \| `phd` |
| language | `en` \| `so` \| `ar` | content language |
| university | char 200 | free text |
| requirements | text ≤ 10,000 | structure/formatting rules |
| guideline_file | file, optional | private storage, PDF/DOCX ≤ 10 MB |
| citation_style | `apa7` \| `harvard` \| `ieee` | default `apa7` |
| format | JSON | font, size, line spacing, margins, heading numbering |
| details | JSON | study area, population, supervisor notes, etc. |
| stage | enum, indexed | see transitions |
| status | `active` \| `completed` \| `archived` | max `THESIS_MAX_ACTIVE` active per user |
| form | FK → forms.Form, null, SET_NULL | questionnaire |
| proposal_status | `not_submitted` \| `submitted` \| `approved` \| `changes_requested` | student-reported |
| tokens_used | int | sum over jobs |

### Stage transitions (server-enforced)

```text
intake → ch1 → research → ch2 → ch3 → [questionnaire] → proposal → data → ch4 → ch5 → book → complete
```

- `ch1 → research` only when Chapter 1 has an approved version; `research → ch2` needs ≥ 5 included
  papers; `ch2 → ch3` needs Chapter 2 approved; `ch3 → proposal` needs Chapter 3 approved
  (questionnaire is optional, any time after Ch3 approval); `data → ch4` needs a validated dataset;
  `ch4 → ch5` needs Chapter 4 approved; `ch5 → book` needs Chapter 5 approved.
- Re-opening an approved chapter (new draft) marks every later chapter `outdated` but does not move
  the stage backwards or delete anything.

## Chapter

| Field | Type | Notes |
|-------|------|-------|
| thesis | FK → Thesis | unique (thesis, number) |
| number | 1–5 | |
| status | `locked` \| `generating` \| `draft` \| `approved` \| `outdated` | |
| current_version | FK → ChapterVersion, null | latest draft shown |
| approved_version | FK → ChapterVersion, null | frozen |
| approved_at | datetime, null | |

## ChapterVersion

| Field | Type | Notes |
|-------|------|-------|
| chapter | FK → Chapter | |
| number | int | 1, 2, 3 … per chapter |
| sections | JSON | `[{key, title, body_markdown, citations:[paper_id], tables:[...], figures:[...]}]` |
| origin | `ai` \| `edit` \| `restore` \| `regenerate_section` | |
| instruction | text ≤ 2,000 | what the student asked for |
| job | FK → GenerationJob, null | |
| summary | text ≤ 3,000 | short summary used as context for later chapters |

Immutable once saved; approval points `Chapter.approved_version` at one row.

## SourcePaper

| Field | Type | Notes |
|-------|------|-------|
| thesis | FK → Thesis | unique (thesis, doi) when doi set; unique (thesis, source, source_id) |
| doi | char 255, null | lowercased |
| source | `openalex` \| `semantic_scholar` \| `crossref` | first confirming registry |
| source_id | char 64 | W…, S2 paperId, or DOI |
| title, authors (JSON), year, venue, abstract | | from the registry, never from AI |
| url, pdf_url | URL | `pdf_url` only if open access |
| is_open_access | bool | |
| fulltext_excerpt | text ≤ 20,000 | only from OA PDFs |
| relevance | float, reason text | from the research agent |
| included | bool | student can remove/add |
| added_by | `agent` \| `student_doi` | |
| number | int | stable citation number within the thesis |

## Decision

| Field | Type | Notes |
|-------|------|-------|
| thesis | FK | |
| stage | enum | where it was made |
| kind | `choice` \| `instruction` \| `note` | |
| text | text ≤ 1,000 | e.g. "Sample size 384 (Cochran, 95%, ±5%)" |
| source | `student` \| `agent` | |

## Dataset and AnalysisResult

| Dataset field | Type | Notes |
|-------|------|-------|
| thesis | FK | latest valid one is used |
| origin | `form` \| `upload` | |
| file | file, null | private; upload only |
| rows, columns | int | |
| schema | JSON | `[{name, type, role: variable/identifier/ignore, label, question_id}]` |
| problems | JSON | validation messages |
| confirmed_at | datetime, null | mapping confirmed by student |

| AnalysisResult field | Type | Notes |
|-------|------|-------|
| dataset | OneToOne | |
| tables | JSON | `[{id, title, columns, rows, note}]` computed numbers |
| figures | JSON | `[{id, title, kind, series}]` (rendered to SVG/PNG on demand) |
| tests | JSON | `[{name, variables, statistic, df, p, n, result, skipped_reason}]` |
| computed_at | datetime | |

## GenerationJob

| Field | Type | Notes |
|-------|------|-------|
| thesis | FK | at most one `queued`/`running` per thesis |
| kind | `chapter` \| `section` \| `research` \| `questionnaire` \| `analysis` \| `document` | |
| target | JSON | e.g. `{"chapter": 2, "section": "gap"}` |
| status | `queued` \| `running` \| `done` \| `failed` | |
| step, progress | char, 0–100 | shown in the UI |
| provider | char | `openai` / `gemini` / `none` |
| input_tokens, output_tokens | int | for cost tracking |
| error | char 300 | user-safe message |
| started_at, finished_at | datetime | stale after 15 minutes |

## ThesisDocument

| Field | Type | Notes |
|-------|------|-------|
| thesis | FK | |
| kind | `proposal` \| `book` | |
| format | `docx` | PDF is the print view |
| file | file | private |
| versions | JSON | chapter → ChapterVersion ids used |

## Change to billing.Payment

| Field | Change |
|-------|--------|
| product | new, `plan` (default) \| `thesis_agent` |
| user | new FK → User, null (set for `thesis_agent`; plan payments keep using `subscription.user`) |
| subscription | becomes nullable; check constraint: `product = 'plan'` ⇒ subscription not null |

Migration is additive (default `plan` for existing rows); no data is rewritten.
