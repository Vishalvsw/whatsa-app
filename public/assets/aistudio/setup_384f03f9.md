# VSW AI WhatsApp Campaign Manager — Setup Guide

## 1. Prerequisites

- **Node.js** >= 20 LTS and **pnpm** >= 9 (or npm workspaces)
- **Python** >= 3.11
- **PostgreSQL** >= 16
- **Redis** >= 7
- **Docker & Docker Compose** (recommended for running Postgres, Redis, and MinIO locally)

---

## 2. Environment Configuration

Copy `.env.example` to `.env` at the repository root (and `apps/web/.env.local` for public frontend URLs only):

- Never put `JWT_*`, `CREDENTIALS_ENCRYPTION_KEY`, `DATABASE_URL`, `LLM_API_KEY`, or Meta tokens in `apps/web` (`NEXT_PUBLIC_*`).
- Generate a 64-char hex key for `CREDENTIALS_ENCRYPTION_KEY`:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```

---

## 3. Local Development Startup (Docker Infrastructure + App Services)

1. **Start infrastructure (PostgreSQL, Redis, MinIO)**:
   ```bash
   docker compose -f infrastructure/docker/docker-compose.yml up -d postgres redis minio
   ```
2. **Install Node.js dependencies & build shared packages**:
   ```bash
   pnpm install
   pnpm --filter "@vsw/*" build
   ```
3. **Run database migrations and seed initial plans, RBAC roles, and Super Admin**:
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```
4. **Set up Python virtual environments for `data-engine` and `ai-engine`**:
   ```bash
   cd services/data-engine && python -m venv .venv && .venv/Scripts/activate && pip install -r requirements.txt
   cd services/ai-engine && python -m venv .venv && .venv/Scripts/activate && pip install -r requirements.txt
   ```
5. **Run all services**:
   - `apps/api`: `pnpm --filter @vsw/api dev` (Port `4000`)
   - `services/campaign-worker`: `pnpm --filter @vsw/campaign-worker dev`
   - `services/data-engine`: `uvicorn app.main:app --port 8001 --reload`
   - `services/ai-engine`: `uvicorn app.main:app --port 8002 --reload`
   - `apps/web`: `pnpm --filter @vsw/web dev` (Port `3000`)

---

## 4. Meta WhatsApp Business Platform Verification (Live Mode)

Local development defaults to `WHATSAPP_MODE=mock`, which routes messages through the clearly-labeled **Mock WhatsApp Adapter** and records simulated events (`is_simulated=true`).

To switch a business tenant to **Live Mode**:
1. Complete **Meta Business Portfolio Verification** at Meta Business Manager.
2. Create a Meta Developer App with the **WhatsApp** product and link your **WhatsApp Business Account (WABA)**.
3. Generate a permanent **System User Access Token** with `whatsapp_business_management` and `whatsapp_business_messaging` permissions.
4. Configure the webhook callback URL (`https://<your-domain>/api/v1/webhooks/whatsapp`) and verify token (`META_WEBHOOK_VERIFY_TOKEN`), subscribing to `messages` and `message_template_status_update`.
5. Enter the **WABA ID**, **Phone Number ID**, and **Access Token** in **WhatsApp Integration** settings inside the VSW dashboard and run **Test Connection** before launching any live campaign.
