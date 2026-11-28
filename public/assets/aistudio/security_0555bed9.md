# VSW AI WhatsApp Campaign Manager — Security & Privacy Architecture

## 1. Authentication & Session Security
- **Password Hashing**: Argon2id (or bcrypt with cost >= 12) for all user passwords; reset/verification tokens are SHA-256 hashed before storage.
- **Session Handling**: Short-lived JWT access tokens (15m) + HTTP-only, `SameSite=Lax/Strict`, `Secure` (in production) refresh cookies stored as hashed records in `user_sessions` for instant revocation.
- **Rate Limiting**: Express rate limiters on auth endpoints (`/login`, `/register`, `/forgot-password`), webhook endpoints, and tenant API routes backed by Redis.

## 2. Multi-Tenant Isolation & RBAC
- **Server-Side Tenant Resolution**: Requests specify target tenant via `X-Tenant-Id` (or token claim), which is **always** verified against `tenant_members` for the authenticated `userId` and active tenant status (`ACTIVE`).
- **PostgreSQL Row-Level Security (RLS)**: Tenant-scoped tables enforce RLS policies matching `app.current_tenant_id`.
- **RBAC**: 7 distinct roles (`SUPER_ADMIN`, `BUSINESS_OWNER`, `BUSINESS_ADMIN`, `CAMPAIGN_MANAGER`, `MARKETING_STAFF`, `SUPPORT_AGENT`, `READ_ONLY_ANALYST`) checked via route-level permission middleware.
- **Super Admin Privacy Boundary**: Super Admin views aggregate counts, health, billing, and audit events—never plaintext customer WhatsApp tokens or unnecessary contact PII.

## 3. Credential & Secret Protection
- **Encryption at Rest**: WhatsApp access tokens and payment secrets are encrypted with **AES-256-GCM** using `CREDENTIALS_ENCRYPTION_KEY` and per-record random 96-bit IVs in `integration_credentials`.
- **Zero Frontend Exposure**: Decryption happens strictly inside `apps/api` and `services/campaign-worker` at request/send time. API responses return masked indicators only (`****1234`).
- **Internal Service Auth**: `apps/api` ↔ `data-engine` / `ai-engine` communication requires `X-Internal-Service-Token` validated via constant-time comparison.

## 4. Webhook, Upload & Input Security
- **Webhook Verification**: Meta webhooks validate `X-Hub-Signature-256` HMAC-SHA256 against `META_APP_SECRET` using raw request body bytes.
- **File Uploads**: Restricted MIME/extension allowlist (`.csv`, `.xlsx`, `.pdf`, `.txt`, `.png`, `.jpg`), max size limits, randomized S3 object keys, and formula-injection sanitization on CSV exports.
- **Validation & XSS/SQLi**: Zod validation on every Node endpoint, Pydantic validation on Python services, parameterized Prisma/SQLAlchemy queries, Helmet security headers, and strict CORS.

## 5. Compliance, Opt-Out & Privacy Controls
- **No Unsolicited Messaging**: Campaigns require `consent_status = VERIFIED` and `is_suppressed = false`.
- **Automatic Opt-Out**: Inbound webhooks matching `STOP`, `UNSUBSCRIBE`, `CANCEL`, `OPT OUT`, or natural-language equivalents automatically populate `suppression_list` and mark `contact_consent.status = WITHDRAWN`.
- **Data Deletion & Retention**: Soft deletion + configurable tenant retention purge jobs; audit logs record all consent changes, exports, approvals, and deletions.
