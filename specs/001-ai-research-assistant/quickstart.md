# Quickstart: validate the feature

## Prerequisites

- `backend/.env` has `GEMINI_API_KEY`. `OPENAI_API_KEY` (or `OPEN_API_key`) and `OPENALEX_API_KEY` are optional, but searches need OpenAlex.
- Install the backend dependencies: `backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt` (this adds the pinned LangGraph stack).
- Local runs use SQLite so the shared Neon DB is not touched. Set `DATABASE_URL=` (empty) for every backend command below.

## 1. Automated checks

```bash
cd backend
DATABASE_URL= .venv/Scripts/python.exe manage.py check
DATABASE_URL= .venv/Scripts/python.exe manage.py makemigrations --check --dry-run
DATABASE_URL= .venv/Scripts/python.exe manage.py test research assistant forms
cd ../frontend && npx tsc --noEmit && npx eslint src
```

Expected: no issues, no missing migrations, all tests OK, and a clean typecheck and lint.

## 2. Run locally

```bash
cd backend && DATABASE_URL= .venv/Scripts/python.exe manage.py migrate
DATABASE_URL= CORS_ALLOWED_ORIGINS=http://localhost:3001 .venv/Scripts/python.exe manage.py runserver 127.0.0.1:8000
cd frontend && npm run dev   # note the port it prints
```

Sign in with a local Pro test user.

## 3. Scenarios

| # | Do | Expect |
|---|----|--------|
| A | Dashboard → type "Effect of mobile money on small business growth in Mogadishu" → **Literature search** | The results page shows steps 1→9. It finishes in under 1 minute with about 100 collected, 10–20 selected, analysis sections in your language, and citations `[n]` |
| B | Switch to **APA** / **IEEE** | Citations and references change style. **Copy** copies the list |
| C | Check **Databases** | OpenAlex shows a count. Google Scholar shows "skipped" until Gemini grounding has billing |
| D | **Save** a paper, then open My saved papers | The paper is listed |
| E | Open **My research** | "AI literature searches" lists the run. Delete removes it |
| F | Chat: "What do recent studies say about mobile money and SMEs in East Africa?" | The answer cites real papers (title, year, link) |
| G | Chat: "Explain a t-test simply" | The answer is direct, with no paper search |
| H | Form → **Change cover** → optional hint → **Generate header image** | The new banner appears, or a clear "not available" message while image billing is off. Nothing is generated without the click |
| I | Remove `GEMINI_API_KEY` and ask in chat | The Claude fallback answers (or the existing friendly error) |
