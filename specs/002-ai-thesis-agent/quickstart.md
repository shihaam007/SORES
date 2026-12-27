# Quickstart: validating the AI Thesis Agent

## Prerequisites

- Backend `.venv` with `backend/requirements.txt` (no new native packages are needed).
- `backend/.env`: `OPENAI_API_KEY`, `GEMINI_API_KEY` (uppercase names), optional
  `SEMANTIC_SCHOLAR_API_KEY`; `THESIS_AGENT_PRICE=30.00`.
- Tests and local runs use SQLite: `DATABASE_URL=` (Constitution II).

## Automated checks

```powershell
cd backend
$env:DATABASE_URL=""; .\.venv\Scripts\python.exe -W ignore manage.py test thesis billing
cd ..\frontend; npx tsc --noEmit; npm run lint; npm run build
```

Expected: all green. AI and registry calls are mocked in tests; no network is needed.

## Manual scenarios (local, SQLite)

1. **Locked**: sign in as a normal user → sidebar shows "AI Thesis Agent 🔒 $30"; `POST
   thesis/theses` returns 403 `thesis_access_required`.
2. **Grant**: as Super Admin, grant access on `/admin/thesis` → the user can open `/thesis`.
3. **Chapter 1 gate**: create a thesis → Chapter 1 draft appears with progress; `POST …/chapters/2/generate`
   returns 409 `stage_locked`; regenerate one section; approve → stage moves to research.
4. **Research**: run research → every paper opens at its DOI/source link; add a DOI by hand; a
   fake DOI returns `doi_not_found`.
5. **Chapter 2**: every `[n]` maps to an included paper; the reference list matches the cited papers.
6. **Questionnaire**: after Chapter 3 approval, create questionnaire → a draft form appears in
   `/forms`, not published.
7. **Data**: upload `specs/002-ai-thesis-agent/fixtures/sample.csv` (added in implementation) →
   mapping → analysis tables equal the expected values in the fixture's answer file.
8. **Book**: with five approved chapters, download DOCX and open in Word; open the print view and
   save as PDF.
9. **Revoke**: revoke access → the user can read theses but every write returns `thesis_read_only`.
10. **Purchase (staging)**: pay $30 with the WaafiPay test wallet → access becomes active after
    the gateway confirms.
