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
