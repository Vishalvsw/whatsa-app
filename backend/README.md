# VSW Engage AI — Python FastAPI + PostgreSQL Backend

Standalone Python FastAPI backend featuring SQLAlchemy 2, Alembic PostgreSQL migrations, Pydantic v2 validation, bcrypt password hashing, JWT access/refresh session authentication, and multi-tenant workspace RBAC.

## Local Setup (PostgreSQL + FastAPI)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
   Set a strong `JWT_SECRET_KEY` (32+ chars) and your `DATABASE_URL` (`postgresql+psycopg://...`).

2. Install dependencies & run migrations:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   alembic upgrade head
   ```

3. Start the API server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   OpenAPI docs: `http://localhost:8000/docs`

4. Or launch both PostgreSQL 16 and FastAPI via Docker:
   ```bash
   docker compose up --build
   ```

5. Seed optional local demo data:
   ```bash
   python -m app.seed
   ```

6. Run tests:
   ```bash
   pytest
   ```

## Implemented Endpoints

- `GET /health` & `GET /ready` & `GET /api/v1/health` — Liveness, readiness, and PostgreSQL health checks
- `POST /api/v1/auth/register` — Create user, organization, default workspace, and issue JWT tokens
- `POST /api/v1/auth/login` — Email/password verification & JWT session creation (rate-limited)
- `POST /api/v1/auth/refresh` — Stateful refresh token rotation
- `GET /api/v1/auth/me` — Current authenticated user & workspace list
- `POST /api/v1/auth/logout` — Revoke active session
- `GET /api/v1/auth/sessions` & `DELETE /api/v1/auth/sessions/{session_id}` — Active session management
- `POST /api/v1/auth/forgot-password` & `POST /api/v1/auth/reset-password` — Password reset with session revocation
- `GET/POST /api/v1/workspaces`, `POST /api/v1/workspaces/{id}/switch`, `PATCH /api/v1/workspaces/{id}`, `GET/POST /api/v1/workspaces/{id}/members`, `PATCH/DELETE /api/v1/workspaces/{id}/members/{membership_id}`, `GET /api/v1/workspaces/{id}/audit-logs`
- `GET/POST /api/v1/contacts`, `POST /api/v1/contacts/import`, `PATCH/DELETE /api/v1/contacts/{id}` — Contacts CRUD, CSV/JSON import, E.164 normalization & category tags
- `GET /api/v1/consent`, `POST /api/v1/consent/record`, `POST /api/v1/consent/opt-out`, `DELETE /api/v1/consent/suppressions/{id}` — Consent audit records & suppression list
- `GET/POST /api/v1/templates`, `POST /api/v1/templates/{id}/submit`, `DELETE /api/v1/templates/{id}` — WhatsApp template lifecycle
- `GET/POST/PATCH /api/v1/campaigns`, `POST /api/v1/campaigns/{id}/validate-compliance`, `approve`, `dispatch`, `cancel` — Compliant campaign workflow
- `GET/POST /api/v1/inbox/conversations`, `POST .../messages`, `takeover`, `handback-ai`, `status` — Live Inbox & human agent takeover
- `GET/POST /api/v1/automations`, `PATCH/DELETE /api/v1/automations/{id}` — Keyword & compliance workflow rules
- `GET /api/v1/analytics` — Funnel, inbox SLA, automation, and business-category metrics
- `GET/PUT /api/v1/whatsapp`, `POST /api/v1/whatsapp/test` — Encrypted WhatsApp Cloud API config & connection check
- `GET/POST /api/v1/webhooks/meta` — Meta Hub verification & HMAC-SHA256 inbound webhook routing (`STOP` opt-out + AI/human handoff)
- `GET/POST/DELETE /api/v1/ai/knowledge`, `POST /api/v1/ai/campaign-chat`, `POST /api/v1/ai/support-test` — Knowledge base & Gemini-backed AI assistant
- `GET /api/v1/billing/credits`, `POST /api/v1/billing/credits/topup` — Workspace credit ledger & RBAC top-ups
- `POST /api/v1/bulk-sender/validate`, `POST /api/v1/bulk-sender/enqueue`, `GET /api/v1/bulk-sender/runs`, `POST /api/v1/bulk-sender/runs/{id}/process`, `POST /api/v1/bulk-sender/runs/{id}/cancel` — Bulk campaign execution & credit accounting
