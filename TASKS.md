# SORES — Tasks: Marxaladda 1 (Form MVP)

Hadafka: foomam la isticmaali karo — builder, link + QR, public form, jawaabaha, export, iyo xeerka 500-ka.
Muddo: toddobaadka 3–7 (eeg PDF-ka, qaybta 05 iyo 14).

| Qofka | Qaybta | Gal |
|---|---|---|
| **Shihaam** | Backend: `forms` + `responses` API, quota | `backend/` |
| **Asma** | Frontend: Form Builder + Share + Responses | `frontend/` |
| **Abdullahi** | Frontend: Public form + Quota modal + tijaabo | `frontend/` |

> Doorarka waa soo jeedin; wada beddelan kartaan.

## Tallaabada 0 — Wada qora KA HOR (maalinta 1, wadajir)
- [ ] Heshiis ku saabsan **form `schema` JSON** (sidee su'aalaha, sections iyo skip logic loo kaydiyo). Ku qor `docs/form-schema.md`.
- [ ] Heshiis ku saabsan **response `answers` JSON** (`{ "<question_id>": value }`).
- [ ] Shihaam wuxuu daabacaa API contract-ka (Swagger `/api/docs/`) ka hor intaan Asma iyo Abdullahi bilaabin.

## Shihaam — Backend
- [ ] App `forms`: models `Form`, `FormCollector` (UUID, `schema` JSONB, `settings` JSONB, `status`, `response_limit` = 500)
- [ ] App `responses`: model `Response` (`answers` JSONB, `status` valid/held, `collector`, `device_hash`, `submitted_at`) + index `(form_id, submitted_at)`
- [ ] CRUD `forms`, `forms/{id}/publish`, `forms/{id}/collectors`
- [ ] Public API: `GET public/forms/{slug}`, `POST public/forms/{slug}/submit` (auth la'aan, **rate-limited**, ka hortag jawaab labo jeer ah)
- [ ] `forms/{id}/qr` (PNG/SVG) iyo link gaaban `sores.so/f/{slug}`
- [ ] **Quota:** 80% ogeysiis, 500 → `quota_reached`, jawaabaha cusub → `held` (marnaba ha la tuurin)
- [ ] `POST forms/{id}/quota-requests`, `PATCH admin/quota-requests/{id}` (Super Admin)
- [ ] `forms/{id}/responses` + `export?fmt=csv|xlsx`
- [ ] Tests: permissions, quota (399/400/500/held), submit validation

## Asma — Form Builder (authenticated UI)
- [ ] Bogga `/forms`: liiska foomamka, "Foom cusub", progress bar quota-ga (0–500)
- [ ] Builder 3 tiir: noocyada su'aalaha (bidix), canvas (dhexe), settings (midig) — `dnd-kit` + `react-hook-form` + `zod`
- [ ] Noocyada su'aalaha: text, long text, email, phone, number, multiple choice, checkboxes, dropdown, yes/no, Likert, date, consent
- [ ] Sections/pages, required, validation, **skip logic editor**
- [ ] Tab **Share:** link la koobiyeeyo, QR code la soo dejin karo, collector links
- [ ] Tab **Responses:** jadwal jawaabaha + badhan Export
- [ ] Luqadaha: summaynta/ereyada UI-ga ee cusub ku dar `lib/i18n.ts` (so/en/ar)

## Abdullahi — Public form + Quota
- [ ] Bogga dadweynaha `/f/[slug]` (SSR, ma u baahna login): soo bandhig foomka
- [ ] Renderer-ka noocyada su'aalaha oo dhan, validation, skip logic (isla `schema` heshiiska)
- [ ] Toggle luqadda Soomaali / Ingiriis ee foomka; qaybta **Consent**
- [ ] Bogga mahadnaqa kadib submit, iyo fariinta edebta ah marka foomku `quota_reached` / xiran yahay
- [ ] **Quota Request modal** (abuuraha foomka): imisa jawaab dheeraad ah, imisa collectors, ujeedada → `POST quota-requests`
- [ ] Offline (PWA): kaydi jawaabaha `IndexedDB`, dir marka internet soo noqdo
- [ ] Tijaabooyin frontend (Playwright ama Vitest) oo ku saabsan renderer-ka

## Habka shaqada (dhammaan)
- Hal task = hal branch: `feature/<magac>-<task>` (tusaale `feature/asma-form-builder`)
- Ha si toos ah ugu riixin `main`; fur **Pull Request**, qof kale ha dib u eego
- Ka hor PR: `npm run build` (frontend) iyo `manage.py test` (backend) ha gudbaan
- Mar walba `git pull` ka hor intaadan bilaabin shaqo cusub
- `.env` ha la commit-gareynin


---

# Marxaladda Admin (Super Admin) — HORE U DHIG

Waxaa la dhisayaa ka hor Form MVP, si Plans, Users iyo Institutions ay diyaar u noqdaan marka quota-gu u baahdo.
Gelitaanka: kaliya `role = super_admin` (permission `IsSuperAdmin` waa jiraa ee `backend/accounts/permissions.py`).

## Shihaam — Backend
- [ ] **A1.** Command `python manage.py create_superadmin` iyo seed-ka plans-ka (Free / Student Pro / Researcher / Institution)
- [ ] **A2.** App `billing`: model `Plan` (name, audience individual/institution, price, interval, `limits` JSONB, `features` JSONB, is_active) + `User.plan` FK + migration
- [ ] **A3.** `admin/plans` CRUD (kaliya Super Admin); user cusub wuxuu si toos ah u helaa plan-ka Free
- [ ] **A4.** `admin/users`: liis + raadin + filter by role/plan, beddel role, activate/deactivate (ha u oggolaan inuu is-hoos u dhigo)
- [ ] **A5.** App `institutions`: model `Institution` (name, slug, domain, verified, plan, seats) + `admin/institutions` (ansixi, verified badge, u qoondee plan)
- [ ] **A6.** Model `AuditLog` (actor, action, target_type, target_id, meta JSONB) oo si toos ah u diiwaangeliya dhammaan isbeddellada admin-ka
- [ ] **A7.** `admin/stats`: isticmaalayaasha role-ka ahaan, is-diiwaangelinta 30-ka maalmood, tirada jaamacadaha
- [ ] **A8.** Tests: user caadi ah wuxuu helaa 403 dhammaan `admin/*`

## Asma — Frontend (UI)
- [ ] **B1.** Layout `/admin` oo sidebar u gaar ah (Overview, Users, Plans, Institutions, Audit log); ha u muuqan ama gali kari qof aan Super Admin ahayn
- [ ] **B2.** **Overview:** cards stats + jaantus is-diiwaangelinta (`admin/stats`)
- [ ] **B3.** **Users:** jadwal, raadin, filter, beddel role, activate/deactivate
- [ ] **B4.** **Plans:** liis + foom abuur/wax ka beddel (price, limits, features toggles); xaqiiji ka hor tirtirka
- [ ] **B5.** **Institutions:** jadwal + badhamada Verify iyo Assign plan
- [ ] **B6.** Ereyada admin-ka ku dar `lib/i18n.ts` (so/en/ar)

## Abdullahi — Frontend (route, audit, tijaabo)
- [ ] **C1.** Ilaalinta route-ka: haddii user aan Super Admin ahayn furo `/admin` → u gudbi dashboard; link "Admin" ka muuji sidebar-ka kaliya Super Admin
- [ ] **C2.** **Audit log** page: jadwal (cidda, falka, bartilmaameedka, waqtiga) + filter
- [ ] **C3.** Hook-yada API ee `lib/admin-api.ts` (users, plans, institutions, stats) oo leh error handling iyo loading
- [ ] **C4.** Tijaabooyin frontend ee route guard-ka (Vitest/Playwright)
- [ ] **C5.** Page-ka **Quota requests** (qolof/placeholder ilaa Form MVP la dhammaystiro)

## Hab-socodka
Shihaam ayaa marka hore daabacaya **A2, A3, A4** (contract-ka Swagger) → Asma iyo Abdullahi waxay bilaabi karaan B/C isla markii endpoints-ku diyaar yihiin. Ilaa markaas, isticmaal xog tijaabo ah (mock).
