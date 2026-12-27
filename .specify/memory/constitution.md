# SORES Constitution

## Core Principles

### I. Secrets Stay Out of Code (NON-NEGOTIABLE)

- API keys, passwords, database URLs and private keys MUST live only in environment files
  (`backend/.env`, `frontend/.env.local`) or server/CI secret stores, never in git, logs,
  chat, specs or test fixtures.
- Provider keys (Anthropic, OpenAI, Gemini, Resend, Google) are read from the environment
  with uppercase names (`OPENAI_API_KEY`, `GEMINI_API_KEY`, …); code MUST degrade gracefully
  when a key is missing.
- Every commit's diff MUST be scanned for secret patterns before it is pushed.
- OAuth client secrets are never requested or stored; only public client IDs are configured.

Rationale: the repository is shared and `main` deploys to a public server; one leaked key
compromises users and billing.

### II. Protect Shared Data

- Automated tests MUST run on local SQLite (`DATABASE_URL=` empty) and MUST NOT touch the
  shared Neon database or production.
- Schema changes MUST ship as Django migrations; after merging, migrations are applied to
  Neon deliberately, and production applies them on deploy.
- User data is never silently discarded: over-quota form responses are held, not dropped;
  deletions that cannot be undone require an explicit admin action.
- Private research is visible only to its owner and reviewers until it is published.

Rationale: the team shares one development database and serves real researchers.

### III. Green Tests Before Merge

- Before any merge to `main`: the backend suite (`manage.py test`), frontend typecheck
  (`tsc`), lint and `npm run build` MUST pass; CI re-runs backend checks and the frontend
  build, and deployment proceeds only if they pass.
- New backend behaviour MUST come with tests covering permissions, validation and failure
  paths; user-facing flows SHOULD be exercised in a real browser before release.
- If teammates pushed meanwhile, merge `origin/main` and re-run the checks before pushing.

Rationale: every push to `main` reaches sores.so within minutes.

### IV. Preserve Working Behaviour

- Changes are additive: existing endpoints, response shapes and user flows keep working
  unless a spec explicitly retires them.
- Features are hidden by commenting out or flags, not by deleting working code, when the
  team may restore them.
- Git history is never rewritten on shared branches: no `git push --force`, no
  `git reset --hard`, no deleting or recloning the repository.
- New dependencies require a stated reason and MUST be pinned when the team's Windows
  machines constrain versions.

Rationale: three developers work in parallel; destroyed history or broken contracts cost
more than the feature gained.

### V. Trilingual, Consistent Interface

- Every user-facing string MUST exist in English, Somali and Arabic, with correct RTL
  layout for Arabic (including emails).
- UI MUST use the SORES design system and shared components, and MUST work at a 390 px
  mobile width as well as on desktop.
- Public pages work without sign-in; actions that expose full content or personal data
  require authentication.

Rationale: SORES exists to serve Somali researchers in the languages they read.

## Platform Constraints

- Backend: Django 6 + Django REST Framework + SimpleJWT, PostgreSQL (Neon for development,
  Docker Postgres in production), Python virtualenv in `backend/.venv`.
- Frontend: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4.
- AI: Anthropic, OpenAI and Gemini behind server-side endpoints only; agent workflows use
  LangGraph. Browsers never receive provider keys.
- Email via Resend from the verified `sores.so` domain; sign-in via email/password, Google,
  and email OTP for Super Admin.
- Deployment: GitHub Actions builds and deploys `main` to the VPS behind sores.so.

## Development Workflow

- One task per branch (`feature/<name>`); `git pull` before starting work.
- Merge to `main` only after the author's checks pass and the change is approved; announce
  merges so teammates pull, and note any required migrations or new environment variables.
- After a deploy, watch the Actions run and verify the change on sores.so.
- Spec Kit flow for substantial features: constitution → specify → plan → tasks →
  implement → converge, with specs kept under `specs/<number>-<name>/`.

## Governance

- This constitution overrides informal practice; plans MUST pass its Constitution Check,
  and reviews verify compliance with principles I–V.
- Amendments are proposed as a pull request or reviewed commit that edits this file, states
  the reason, and is agreed by the team (Shihaam, Asma, Abdullahi).
- Versioning: MAJOR for removing or redefining a principle, MINOR for adding a principle or
  section or materially expanding guidance, PATCH for clarifications and wording.
- Any justified exception to a principle MUST be recorded in the relevant plan's
  Complexity Tracking section.

**Version**: 1.0.0 | **Ratified**: 2026-12-27 | **Last Amended**: 2026-12-27
