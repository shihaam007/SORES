# Data Model

## LiteratureReview (new table `literature_reviews`, migration `research/0004`)

| Field | Type | Rules |
|-------|------|-------|
| id | UUID (TimeStampedModel) | primary key |
| owner | FK → User | cascade delete; every query is filtered by owner |
| title | text ≤ 400 | 5–400 characters, required |
| locale | text ≤ 5 | `en` / `so` / `ar`, taken from the user's interface language |
| status | `running` / `done` / `failed` | indexed |
| stage | small int 1–9 | the step that is running, or the last one reached |
| keywords | JSON | `{keywords[], synonyms[], boolean_query, search_queries[]}` |
| sources | JSON | `{openalex: n \| null, google_scholar: n \| null, *_error?}` |
| collected | int | papers before duplicates are removed |
| unique | int | papers after duplicates are removed |
| papers | JSON list | the selected 10–20 papers (see Selected paper below) |
| analysis | JSON | `{overview, findings, methods, gaps, directions}`, each 6000 characters or less |
| provider | text | which AI wrote the analysis (`openai` / `gemini`) |
| error | text ≤ 300 | a short reason when the run failed |
| created_at / updated_at | datetime | `updated_at` is used to find interrupted runs |

**State transitions**:

```text
running(stage 1..9) ──▶ done (stage 9)
        │
        └──▶ failed (any stage; also when still running 15 minutes after the last update: error "interrupted")
```

**Limits**: at most `LITERATURE_RUNS_PER_USER_DAY` new rows per user per day (default 10).

## Selected paper (an item in `LiteratureReview.papers`)

`n` (1-based), `id` (OpenAlex W-id), `title`, `authors[]` (up to 25), `year`, `venue`, `doi`, `url`, `pdf_url`, `open_access`, `citations`, `sources[]` (`openalex` / `google_scholar`), `score`, `abstract` (the text that was read, up to 1500 characters), `read_from` (`abstract` / `pdf` / `title`), `finding`, `method`, `gap`, `apa`, `ieee`.

## Chat agent state (in memory only, never stored)

`contents` (Gemini conversation turns), `searches` (int, 3 or fewer), `answer` (text). The browser keeps the chat history in localStorage, as it does today.

## Form banner (existing)

`Form.banner` (file) and `settings_json.theme.cover`. A generated image is stored exactly like an upload: the file goes in `banner`, `cover` is cleared, and the old file is deleted. Daily count: `HEADER_IMAGES_PER_USER_DAY` (cache counter, default 10).
