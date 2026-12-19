# SORES — Somali Researchers

Madal AI ah oo caawisa cilmi-baarayaasha Soomaaliyeed. Qorshaha buuxa: `SORES_Qorshaha_Dhisidda.pdf`.

| Gal | Tiknoolajiyad |
|---|---|
| `backend/` | Django 6 + DRF + SimpleJWT, database: **Neon (PostgreSQL)** |
| `frontend/` | Next.js 16 + TypeScript + Tailwind CSS 4 |

## Bilaabid (local)

### 1. Backend
```powershell
cd backend
copy .env.example .env        # ku qor DATABASE_URL-ka Neon
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py createsuperuser
.\.venv\Scripts\python.exe manage.py runserver
```
- API: http://localhost:8000/api/v1/
- Docs (Swagger): http://localhost:8000/api/docs/
- Admin: http://localhost:8000/admin/

Haddii `DATABASE_URL` uu madhan yahay, SQLite ayaa loo isticmaalaa si ku meel gaar ah.

### 2. Frontend
```powershell
cd frontend
copy .env.example .env.local
npm install
npm run dev
```
- http://localhost:3000

## Xaaladda roadmap-ka
- [x] **Marxaladda 0:** auth (JWT), 4 role, design system, login + layout
- [ ] Marxaladda 1: Form MVP
- [ ] Marxaladda 2: Auto-Analysis
- [ ] Marxaladda 3: AI Research
- [ ] Marxaladda 4: Jaamacadaha
- [ ] Marxaladda 5: Billing & Launch
