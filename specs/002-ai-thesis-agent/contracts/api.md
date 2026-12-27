# API Contract: AI Thesis Agent

Base: `/api/v1/`. JWT auth as elsewhere. Errors follow DRF (`{"detail", "code"}`).

Access codes:
- `401` not signed in.
- `403 {"code": "thesis_access_required", "price": "30.00", "currency": "USD"}` — no access.
- `403 {"code": "thesis_read_only"}` — access revoked: GET still works, writes do not.
- `404` — a thesis that is not yours (ids are not revealed).
- `409 {"code": "job_running"}` — another generation is running for this thesis.
- `409 {"code": "stage_locked", "needs": "approve_chapter_1"}` — approval gate.
- `429 {"code": "thesis_limit", "resets_at"}` — daily job or token budget reached.

## Access and purchase

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| GET | `thesis/access` | signed in | `{has_access, source, price, currency, read_only}` (drives the sidebar lock) |
| POST | `thesis/checkout/pay` | signed in, no access | `{method, phone?, reference?}` → same shape as `billing/checkout/pay` (redirect URL or `awaiting_confirmation`) |
| GET | `thesis/checkout/status/{payment_id}` | owner | payment status; on `paid`, access is active |
| GET | `admin/thesis/access?q=&source=&active=` | Super Admin | list of users with access |
| POST | `admin/thesis/access` | Super Admin | `{user_id, reason}` grant |
| POST | `admin/thesis/access/{user_id}/revoke` | Super Admin | `{reason}` revoke |
| GET | `admin/thesis/usage?from=&to=` | Super Admin | jobs, tokens and estimated cost per user |

The WaafiPay webhook and the admin "approve bank payment" endpoint stay the same; they now
also confirm `thesis_agent` payments.

## Theses

| Method | Path | Purpose |
|--------|------|---------|
| GET | `thesis/theses` | my theses (title, stage, status, updated) |
| POST | `thesis/theses` | intake → creates thesis at `ch1` and starts the Chapter 1 job |
| GET | `thesis/theses/{id}` | full state: settings, stage, chapters (status, versions count), running job, next allowed actions |
| PATCH | `thesis/theses/{id}` | edit settings/details, `proposal_status`, archive |
| DELETE | `thesis/theses/{id}` | delete (owner) |
| POST | `thesis/theses/{id}/guideline` | upload university guideline (PDF/DOCX) |
| GET | `thesis/theses/{id}/decisions` · POST · DELETE `…/decisions/{did}` | decision log |

## Chapters

| Method | Path | Purpose |
|--------|------|---------|
| GET | `thesis/theses/{id}/chapters/{n}` | current draft + approved version + status |
| POST | `thesis/theses/{id}/chapters/{n}/generate` | `{instruction?}` → `202 {job}`; gate-checked |
| POST | `thesis/theses/{id}/chapters/{n}/sections/{key}/regenerate` | `{instruction?}` → `202 {job}` |
| PUT | `thesis/theses/{id}/chapters/{n}` | manual edit `{sections, base_version}` → new version (409 if base is stale) |
| POST | `thesis/theses/{id}/chapters/{n}/approve` | `{version}` → approves that version, advances stage |
| GET | `thesis/theses/{id}/chapters/{n}/versions` | version list |
| POST | `thesis/theses/{id}/chapters/{n}/versions/{v}/restore` | restore as new draft |

## Research (papers)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `thesis/theses/{id}/research` | `{extra_keywords?}` → `202 {job}` (research agent) |
| GET | `thesis/theses/{id}/papers` | papers with source, DOI, links, included flag |
| PATCH | `thesis/theses/{id}/papers/{pid}` | `{included}` |
| POST | `thesis/theses/{id}/papers` | `{doi}` → verified in registries, else 400 `doi_not_found` |

## Questionnaire, data and analysis

| Method | Path | Purpose |
|--------|------|---------|
| POST | `thesis/theses/{id}/questionnaire` | `202 {job}` → creates a draft Form; result `{form_id}` |
| POST | `thesis/theses/{id}/datasets` | multipart file (CSV/XLSX) **or** `{from_form: true}` → dataset with detected schema and problems |
| GET | `thesis/theses/{id}/datasets/{did}` | schema, problems, preview (first 20 rows, identifiers masked) |
| PUT | `thesis/theses/{id}/datasets/{did}/mapping` | confirm roles/labels → `202 {job}` (analysis) |
| GET | `thesis/theses/{id}/analysis` | computed tables, figures, tests |
| GET | `thesis/theses/{id}/figures/{fid}.(svg|png)` | rendered chart |

## Jobs and documents

| Method | Path | Purpose |
|--------|------|---------|
| GET | `thesis/jobs/{job_id}` | `{status, step, progress, error}` — the page polls every 3 s |
| POST | `thesis/theses/{id}/documents` | `{kind: proposal|book}` → `202 {job}`; gate-checked |
| GET | `thesis/theses/{id}/documents/{doc_id}` | DOCX download (owner only, `Content-Disposition: attachment`) |
| GET | `thesis/theses/{id}/print?kind=proposal|book` | print-ready HTML data for the PDF view |

## Frontend routes

| Route | Purpose |
|-------|---------|
| `/thesis` | locked page with $30 and pay button **or** my theses list |
| `/thesis/checkout` | payment methods (reuses checkout components) |
| `/thesis/new` | intake form |
| `/thesis/[id]` | workspace: stage stepper (left), current step (centre), papers/decisions/versions (right) |
| `/thesis/[id]/chapters/[n]` | chapter editor: sections, regenerate, versions, approve |
| `/thesis/[id]/papers` | research results |
| `/thesis/[id]/data` | upload / link form, mapping, analysis preview |
| `/thesis/[id]/print` | print view (Save as PDF) |
| `/admin/thesis` | access list, grant/revoke, usage and cost |
| `/admin/users/[id]` | adds a "Thesis Agent access" card (grant/revoke) |
