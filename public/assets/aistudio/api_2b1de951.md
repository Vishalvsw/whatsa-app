# VSW AI WhatsApp Campaign Manager — API & Inter-Service Contracts

All client traffic enters `apps/api` under `/api/v1/*` and WebSocket namespace `/ws`.  
Internal service calls (`apps/api` → `services/data-engine` and `services/ai-engine`) use an HMAC/shared header `X-Internal-Service-Token` and explicitly pass `tenant_id` + `actor_user_id` validated by `apps/api`.

---

## 1. Authentication & Tenant Context (`/api/v1/auth`, `/api/v1/tenants`)

- `POST /api/v1/auth/register` — Register user + initial business tenant (assigns `BUSINESS_OWNER` + default trial/Starter subscription).
- `POST /api/v1/auth/login` — Email/password login; returns access JWT + HTTP-only refresh cookie + accessible tenants list.
- `POST /api/v1/auth/refresh` — Rotate refresh token.
- `POST /api/v1/auth/logout` — Revoke session.
- `POST /api/v1/auth/verify-email` — Verify email token.
- `POST /api/v1/auth/forgot-password` & `POST /api/v1/auth/reset-password` — Secure token reset flow.
- `GET /api/v1/auth/me` — Current user, active tenant, resolved RBAC permissions.
- `POST /api/v1/tenants` — Create additional business workspace.
- `POST /api/v1/tenants/switch` — Switch active tenant (validates membership in `tenant_members` server-side).
- `GET /api/v1/team`, `POST /api/v1/team/invite`, `PATCH /api/v1/team/:memberId/role`, `DELETE /api/v1/team/:memberId`.

**Tenant Isolation Rule**: `X-Tenant-Id` header or route param is **never** trusted alone; middleware verifies `(userId, tenantId)` in `tenant_members` and sets PostgreSQL RLS session variables inside each transaction.

---

## 2. Contacts, Imports & Segments (`/api/v1/contacts`, `/api/v1/imports`, `/api/v1/segments`)

- `GET /api/v1/contacts` — Cursor-paginated list with filters (`formatStatus`, `consentStatus`, `isSuppressed`, `duplicateStatus`, `tagId`, `segmentId`, search).
- `POST /api/v1/contacts` — Create single contact (with E.164 normalization).
- `PATCH /api/v1/contacts/:id` & `DELETE /api/v1/contacts/:id` (soft delete).
- `POST /api/v1/contacts/export` — RBAC-gated CSV/XLSX streaming export.
- `POST /api/v1/imports/upload` — Multipart CSV/XLSX upload (streams to storage, returns detected columns + 20-row preview).
- `POST /api/v1/imports/:id/start` — Confirm column mapping and enqueue BullMQ `contact-imports` job.
- `GET /api/v1/imports` & `GET /api/v1/imports/:id` — Import history, live progress, quality breakdown.
- `GET /api/v1/imports/:id/errors` — Paginated row errors or downloadable error CSV.
- `GET /api/v1/segments`, `POST /api/v1/segments`, `POST /api/v1/segments/preview`.

---

## 3. Consent & Compliance (`/api/v1/consent`)

- `GET /api/v1/consent/summary` — Real counts: total, verified, missing, under review, withdrawn, suppressed, eligible audience.
- `POST /api/v1/consent/record` — Record documented consent evidence (`source`, `date`, `purpose`, `businessIdentity`, `evidenceRef`, `category`).
- `POST /api/v1/consent/:id/review` — Approve (`VERIFIED`) or reject (`MISSING`) imported evidence.
- `POST /api/v1/consent/opt-out` — Add to `suppression_list` and mark `WITHDRAWN`.
- `GET /api/v1/consent/suppression` — View tenant suppression list.

---

## 4. WhatsApp Integration & Templates (`/api/v1/whatsapp`, `/api/v1/templates`, `/api/v1/webhooks/whatsapp`)

- `GET /api/v1/whatsapp/accounts` — Returns masked connection status (never returns raw access tokens).
- `POST /api/v1/whatsapp/accounts` — Configure WABA ID, Phone Number ID, encrypted token, or enable `MOCK` mode.
- `POST /api/v1/whatsapp/accounts/:id/test` — Runs live Graph API check (when `LIVE`) or test-mode check (when `MOCK`) to an authorized test recipient.
- `POST /api/v1/whatsapp/accounts/:id/sync-templates` — Sync template approvals from Meta API / Mock registry.
- `GET /api/v1/webhooks/whatsapp` — Meta hub challenge verification.
- `POST /api/v1/webhooks/whatsapp` — Verifies `X-Hub-Signature-256` (or mock test secret in `MOCK` mode), stores idempotently in `whatsapp_webhook_events`, enqueues `webhook-processor`.
- `GET/POST/PATCH /api/v1/templates`, `POST /api/v1/templates/:id/submit`, `GET /api/v1/templates/:id/versions`.

---

## 5. Campaigns (`/api/v1/campaigns`)

- `GET /api/v1/campaigns` & `GET /api/v1/campaigns/:id`
- `POST /api/v1/campaigns` — Create `DRAFT` campaign (from UI or drafted by AI, never auto-approved).
- `POST /api/v1/campaigns/:id/validate-compliance` — Snapshots eligible vs. excluded recipients (blocks unverified consent, invalid numbers, suppressed contacts).
- `POST /api/v1/campaigns/:id/approve` — Requires `campaigns:approve` permission; explicit human approval gate.
- `POST /api/v1/campaigns/:id/schedule` — Transitions `APPROVED` → `SCHEDULED` and enqueues `campaign-scheduler` job.
- `POST /api/v1/campaigns/:id/pause`, `POST /api/v1/campaigns/:id/resume`, `POST /api/v1/campaigns/:id/cancel`
- `POST /api/v1/campaigns/:id/test-send` — Sends to an authorized test recipient.
- `GET /api/v1/campaigns/:id/analytics` — Real counts from `messages` & `message_events` distinguishing `0`, `unknown`, and `unavailable`.

---

## 6. AI Agents & Conversations (`/api/v1/ai`, `/api/v1/conversations`)

- `GET/PATCH /api/v1/ai/agents` — Configure Campaign Intelligence Agent & Customer Support Agent (tone, languages, operating hours, escalation rules).
- `POST /api/v1/ai/campaign-assistant/chat` — Sends prompt to `ai-engine` with tenant scope; returns grounded analysis or `DRAFT` campaign payload.
- `GET/POST/DELETE /api/v1/ai/knowledge` — Manage FAQs, catalogues, policies, and uploaded docs.
- `GET /api/v1/conversations`, `GET /api/v1/conversations/:id/messages`, `POST /api/v1/conversations/:id/reply`, `POST /api/v1/conversations/:id/takeover`, `POST /api/v1/conversations/:id/resolve`.

---

## 7. Billing, Analytics & Super Admin (`/api/v1/billing`, `/api/v1/analytics`, `/api/v1/admin`)

- `GET /api/v1/billing/plans`, `GET /api/v1/billing/subscription`, `POST /api/v1/billing/subscribe`, `POST /api/v1/billing/checkout-test`, `GET /api/v1/billing/invoices`.
- `GET /api/v1/analytics/overview`, `GET /api/v1/analytics/contacts`, `GET /api/v1/analytics/campaigns`, `GET /api/v1/analytics/ai`, `GET /api/v1/analytics/export`.
- `GET /api/v1/admin/overview`, `GET /api/v1/admin/tenants`, `PATCH /api/v1/admin/tenants/:id/status`, `PATCH /api/v1/admin/plans/:id`, `GET /api/v1/admin/audit-logs`, `GET /api/v1/admin/health`, `POST /api/v1/admin/announcements`.

---

## 8. Internal Service Contracts (`data-engine` & `ai-engine`)

### `services/data-engine` (FastAPI)
- `POST /internal/v1/imports/inspect` — Reads first N rows from CSV/XLSX in storage, auto-detects column mappings (`full_name`, `phone`, `email`, etc.), returns preview.
- `POST /internal/v1/imports/process` — Streams full file in 5,000-row chunks, normalizes phones to E.164, detects in-file & in-tenant duplicates, inserts into `contacts` & `contact_import_errors`, updates `contact_imports` progress, writes error CSV to storage.

### `services/ai-engine` (FastAPI)
- `POST /internal/v1/campaign-agent/query` — Executes LangGraph workflow with tenant-scoped read tools (`get_import_summary`, `get_consent_summary`, `get_campaign_metrics`, `generate_draft_template`, `translate_copy`). Never executes mutations without returning a `DRAFT` recommendation.
- `POST /internal/v1/support-agent/reply` — Loads tenant `ai_agents` config, `knowledge_documents`, operating hours, and conversation history; generates grounded reply in EN/HI/KN or triggers `escalate_to_human=true` when confidence is low or user requests human support.
