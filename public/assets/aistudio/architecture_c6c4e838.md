# VSW AI WhatsApp Campaign Manager — System Architecture

**Company:** VSW Data Solutions (https://www.vswdatasolutions.in)  
**Tagline:** Organize. Engage. Automate. Grow.

---

## 1. Architectural Overview

VSW AI WhatsApp Campaign Manager uses a **requirement-driven hybrid monorepo architecture** combining:

1. **Frontend (`apps/web`)**: Next.js (App Router), React, TypeScript, Tailwind CSS, Recharts, Socket.IO client. Serves the multi-tenant business SaaS UI and Super Admin dashboard. Communicates strictly with `apps/api` over authenticated HTTPS REST + WebSocket APIs. Never holds database credentials, LLM keys, or WhatsApp tokens.
2. **Core Backend (`apps/api`)**: Node.js, Express.js, TypeScript, Prisma ORM, Zod, Socket.IO, BullMQ producers. Owns authentication, RBAC, tenant isolation, subscription/usage enforcement, consent & compliance rules, template management, campaign lifecycle & human-approval gates, WhatsApp Business Cloud API / Mock integration, webhook ingestion, and realtime notifications.
3. **Campaign & Queue Worker (`services/campaign-worker`)**: Node.js/TypeScript BullMQ consumers backed by Redis. Executes asynchronous contact import orchestration, scheduled campaign dispatching, rate-limited WhatsApp message sending with idempotency keys & dead-letter queues, webhook event processing, and analytics aggregation.
4. **Data Intelligence Service (`services/data-engine`)**: Python FastAPI, Pandas, openpyxl, `phonenumbers`, Pydantic, SQLAlchemy/psycopg. Handles high-volume CSV/XLSX parsing (targeted up to 1,000,000 rows), column auto-detection, chunked validation, E.164 normalization, duplicate detection, and streaming batch inserts without loading full datasets into memory.
5. **AI Engine (`services/ai-engine`)**: Python FastAPI, Pydantic, LangGraph, configurable LLM provider (OpenAI / Gemini / Anthropic / deterministic local mock). Runs:
   - **VSW Campaign Intelligence Agent**: Analyzes real contact/import/campaign DB metrics via scoped tool calls, drafts multilingual messages (English, Hindi, Kannada, Marathi), suggests branded templates. **Cannot** approve or launch campaigns or grant consent.
   - **AI Customer Support Agent**: Handles inbound WhatsApp support threads using tenant-isolated knowledge documents, FAQs, pricing/catalogue records, operating hours, and confidence-based human escalation.
6. **Data & Infrastructure Layer**:
   - **PostgreSQL 16**: System of record with Prisma migrations, performance indexes, soft deletion, and Row-Level Security (RLS) for tenant isolation.
   - **Redis 7**: BullMQ job queues, rate-limit counters (per tenant & per WhatsApp Phone Number ID), and short-lived caching.
   - **S3-Compatible Object Storage (MinIO locally / AWS S3 in production)**: Stores uploaded CSV/XLSX import files, import error reports, template media headers, knowledge base documents, and encrypted database backups.

---

## 2. Service Boundaries & Ownership

| Responsibility | Owner | Notes |
|---|---|---|
| Auth, Sessions, RBAC, Tenant Switching | `apps/api` | JWT access + HTTP-only refresh cookie; tenant resolved via `tenant_members` |
| Super Admin Platform Governance | `apps/api` | Tenant suspension, plans, health, audit logs; redacts credentials & PII |
| Consent, Suppression & Compliance Gate | `apps/api` | Deterministic SQL/service rules; blocks unverified/opted-out/suppressed contacts |
| WhatsApp Cloud API & Mock Adapter | `apps/api` & `campaign-worker` | Encrypted credentials (`AES-256-GCM`) decrypted only server-side |
| CSV/XLSX Streaming, Validation, E.164, Dedup | `services/data-engine` | Streams chunks (5k–10k rows) from S3/local storage into Postgres |
| Campaign Scheduling, Rate Limits, Retries, DLQ | `services/campaign-worker` | BullMQ queues with per-PhoneNumberID rate limits & idempotency keys |
| AI Campaign Agent & AI Support Agent | `services/ai-engine` | Reads strictly tenant-scoped data; enforces zero-fabrication & human approval |
| UI, Charts, Visual Template Editor | `apps/web` | Pure client/SSR presentation layer calling `apps/api` |

---

## 3. Service Communication Diagram

```mermaid
flowchart LR
    User["Business User / Super Admin Browser"] -->|HTTPS REST & WSS| Web["apps/web (Next.js)"]
    Meta["Meta WhatsApp Cloud API / Mock Webhook"] -->|HTTPS Signed Webhook| Api["apps/api (Express + Socket.IO)"]
    Web -->|Authenticated REST + Socket.IO| Api

    Api -->|Prisma + RLS| PG[("PostgreSQL 16")]
    Api -->|Enqueue Jobs / PubSub| Redis[("Redis 7 + BullMQ")]
    Api -->|Presigned / Stream Upload| S3[("S3 / MinIO Storage")]
    Api -->|Internal HTTP + X-Service-Token| DataEng["services/data-engine (FastAPI + Pandas)"]
    Api -->|Internal HTTP + X-Service-Token| AiEng["services/ai-engine (FastAPI + LangGraph)"]

    Worker["services/campaign-worker (BullMQ)"] -->|Consume Jobs| Redis
    Worker -->|Prisma + RLS| PG
    Worker -->|Invoke Import/Quality Batch| DataEng
    Worker -->|Invoke AI Support Reply| AiEng
    Worker -->|Send Template / Support Msg| Meta
    Worker -->|Emit Progress / Status| Redis

    DataEng -->|Read Upload / Write Error CSV| S3
    DataEng -->|Stream Batch COPY / Upsert| PG

    AiEng -->|Scoped Read Queries| PG
    AiEng -->|Read Knowledge Docs| S3
    AiEng -->|Structured LLM Calls| LLM["Configurable LLM Provider"]
```

---

## 4. Monorepo Folder Structure

```text
vswwatsap/
├── apps/
│   ├── web/                        # Next.js App Router frontend
│   │   ├── src/app/                # Routes: auth, dashboard, super-admin
│   │   ├── src/components/         # Reusable UI, charts, template builder
│   │   └── src/lib/                # API client, socket client, auth context
│   └── api/                        # Core Express.js TypeScript backend
│       ├── src/modules/            # auth, tenants, contacts, consent, templates, campaigns, whatsapp, ai, billing, admin
│       ├── src/middleware/         # auth, rbac, tenantContext, rateLimit, validation, errorHandler
│       ├── src/adapters/           # whatsapp (Meta Cloud + Mock), storage (S3/local), payment (Test/Stripe/Razorpay)
│       └── src/queues/             # BullMQ queue producers & Socket.IO bridge
├── services/
│   ├── ai-engine/                  # Python FastAPI + LangGraph AI services
│   │   ├── app/agents/             # campaign_agent.py, support_agent.py
│   │   ├── app/providers/          # llm_provider.py (OpenAI/Gemini/Mock)
│   │   └── app/tools/              # Tenant-scoped DB & analytics readers
│   ├── data-engine/                # Python FastAPI + Pandas contact engine
│   │   ├── app/parsers/            # csv_stream.py, xlsx_stream.py
│   │   ├── app/validators/         # phone_e164.py, email.py, quality.py
│   │   └── app/importers/          # batch_loader.py, error_reporter.py
│   └── campaign-worker/            # BullMQ worker processes
│       └── src/workers/            # import, quality, scheduler, sender, webhook, analytics
├── packages/
│   ├── shared-types/               # Shared TS interfaces, enums, API DTOs
│   ├── validation/                 # Shared Zod schemas
│   └── utilities/                  # AES-256-GCM crypto, logger, idempotency, date/phone helpers
├── database/
│   ├── prisma/
│   │   ├── schema.prisma           # Full PostgreSQL schema
│   │   ├── migrations/             # Prisma SQL migrations + RLS policies
│   │   └── seeds/                  # Plans, RBAC roles/permissions, demo seed
├── infrastructure/
│   ├── docker/                     # Dockerfiles, postgres init, nginx/caddy templates
│   └── deployment/                 # docker-compose.yml, backup.sh, restore.sh, retention.sql
└── docs/
    ├── architecture.md
    ├── database.md
    ├── api.md
    ├── setup.md
    ├── security.md
    ├── deployment.md
    └── checklist.md
```

---

## 5. Contact Validity vs. WhatsApp Eligibility vs. Consent

A core domain rule enforced across database constraints, `data-engine`, `api`, `campaign-worker`, and `ai-engine`:

1. **Format Validity (`format_status`)**: Whether a phone number parses into valid E.164 format.
2. **WhatsApp Delivery Eligibility (`whatsapp_eligibility`)**: Initially `UNKNOWN`. Only updated by official Meta Cloud API delivery/failure webhook outcomes (never mass-probed or enumerated).
3. **Marketing/Messaging Consent (`consent_status` + `is_suppressed`)**: Requires documented `contact_consent` evidence (`VERIFIED`). AI cannot infer or grant consent. Opt-outs (`STOP`, `UNSUBSCRIBE`, natural-language opt-out) automatically insert into `suppression_list` and block future campaign targeting.

---

## 6. Environment Variables & External Accounts

### Required Environment Variables
- **Database & Cache**: `DATABASE_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `REDIS_URL`
- **Auth & Security**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CREDENTIALS_ENCRYPTION_KEY` (32-byte hex/base64 for AES-256-GCM), `INTERNAL_SERVICE_SECRET` (HMAC/shared token for `api` ↔ `ai-engine` / `data-engine`), `CORS_ORIGINS`
- **Object Storage**: `STORAGE_PROVIDER` (`s3` | `local`), `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`
- **WhatsApp Integration**: `WHATSAPP_MODE` (`mock` | `live`), `META_GRAPH_API_VERSION` (e.g. `v21.0`), `META_APP_SECRET` (for webhook X-Hub-Signature-256 verification), `META_WEBHOOK_VERIFY_TOKEN`
- **AI Engine**: `LLM_PROVIDER` (`mock` | `openai` | `gemini` | `anthropic`), `LLM_API_KEY`, `LLM_MODEL`
- **Billing**: `PAYMENT_PROVIDER` (`test` | `razorpay` | `stripe`), `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`
- **Frontend**: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` (public URLs only; zero secrets)

### External Accounts Required for Production (Optional in Local Dev via Mock Adapters)
1. **Meta Business Portfolio & WhatsApp Business Platform App** (Business verification, WABA ID, Phone Number ID, System User permanent access token, approved message templates).
2. **LLM Provider Account** (Google Gemini API or OpenAI API key for live AI agents; deterministic mock available for offline testing).
3. **S3-Compatible Object Storage** (AWS S3, Cloudflare R2, or MinIO in Docker).
4. **Official Payment Gateway** (Razorpay or Stripe test/live keys).
5. **Transactional Email (SMTP / Resend / SES)** for email verification, password resets, and team invitations (console/outbox logger in local dev).

---

## 7. Potential Implementation Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **1M-Row Import OOM / Timeouts** | Node/Browser crash on large CSV/XLSX | Stream upload to S3/disk; chunked Pandas/openpyxl reading (5k rows/batch) + Postgres `COPY`/batch upsert; keyset pagination in UI. |
| **Cross-Tenant Data Leakage** | Critical security breach | Resolve `tenantId` strictly from authenticated `tenant_members` membership, enforce Prisma scoping middleware + PostgreSQL RLS, and test isolation explicitly. |
| **Duplicate Campaign Sends on Worker Retry** | Customer spam & Meta quality drop | Unique `(campaign_id, contact_id)` in `campaign_recipients`, deterministic idempotency keys per recipient message, atomic DB status transitions. |
| **Sending Without Consent or After Opt-Out** | Legal & Meta policy violation | Hard compliance filter at audience snapshot creation AND re-check at send-time in `campaign-worker` against `suppression_list`. |
| **AI Hallucinating Metrics, Prices, or Consent** | Compliance & trust failure | AI agents use deterministic DB tool outputs only, read-only SQL/API tools, explicit human approval gate before scheduling, and refuse ungrounded pricing/policy claims. |
| **Unconfigured External APIs Blocking Local Tests** | Inability to verify MVP locally | Explicit `MOCK` WhatsApp adapter, `test` payment adapter, local S3/disk fallback, and deterministic `mock` LLM fallback—always visibly tagged as simulated/mock. |
