# VSW AI WhatsApp Campaign Manager — Database Architecture

**Engine:** PostgreSQL 16  
**Primary ORM (Node.js):** Prisma (`database/prisma/schema.prisma`)  
**Python Access (`services/data-engine`, `services/ai-engine`):** SQLAlchemy / `psycopg` (parameterized, tenant-scoped)

---

## 1. Core Design Principles

1. **Normalized Multi-Tenant Schema**: Every business-owned table carries `tenant_id` referencing `tenants(id)` with cascading/restricted integrity rules.
2. **Defense-in-Depth Isolation**: Application queries filter by authorized `tenant_id` AND PostgreSQL Row-Level Security (RLS) policies enforce `tenant_id = current_setting('app.current_tenant_id', true)::uuid` (bypassed only when `app.is_super_admin = 'true'`).
3. **1,000,000+ Contact Scalability**:
   - No `OFFSET` pagination on large contact lists; cursor/keyset pagination on `(tenant_id, created_at, id)`.
   - Composite indexes on `(tenant_id, phone_e164)`, `(tenant_id, consent_status, is_suppressed, format_status)`, and `(tenant_id, import_id)`.
   - Batch ingestion via staging/chunked `COPY` or multi-row `INSERT ... ON CONFLICT`.
4. **Strict Separation of Contact States**:
   - Format validity (`format_status`) ≠ WhatsApp eligibility (`whatsapp_eligibility`) ≠ Consent (`consent_status`) ≠ Suppression (`is_suppressed`).

---

## 2. Entity Relationship Summary (31+ Tables)

### Identity, Access & Multi-Tenancy
- `users`: Global user accounts (`id`, `email`, `password_hash`, `full_name`, `is_super_admin`, `email_verified_at`, `is_active`, `deleted_at`, timestamps).
- `user_sessions`: Refresh token hashes, device metadata, expiry, revocation.
- `verification_tokens`: Hashed email verification and password reset tokens with expiry.
- `tenants`: Business workspaces (`id`, `name`, `slug`, `industry`, `timezone`, `status` [`ACTIVE`, `SUSPENDED`], `data_retention_days`, `deleted_at`, timestamps).
- `roles`: Platform/tenant roles (`SUPER_ADMIN`, `BUSINESS_OWNER`, `BUSINESS_ADMIN`, `CAMPAIGN_MANAGER`, `MARKETING_STAFF`, `SUPPORT_AGENT`, `READ_ONLY_ANALYST`).
- `permissions` & `role_permissions`: Granular capabilities (e.g., `contacts:import`, `campaigns:approve`, `whatsapp:configure`, `billing:manage`).
- `tenant_members`: Join between `users`, `tenants`, and `roles` (`UNIQUE(tenant_id, user_id)`).
- `team_invitations`: Pending email invitations with `token_hash`, `role_id`, `expires_at`, `accepted_at`.
- `platform_announcements`: Super Admin system-wide banners/notices.

### Contact Intelligence, Consent & Compliance
- `contacts`:
  - Identity: `id`, `tenant_id`, `import_id`, `full_name`, `phone_raw`, `country_code`, `phone_e164`, `email`, `city`, `state`, `country`, `business_name`, `source`, `custom_fields` (JSONB).
  - Separated Statuses:
    - `format_status` (`VALID`, `INVALID`, `UNKNOWN`)
    - `duplicate_status` (`UNIQUE`, `DUPLICATE_IN_FILE`, `DUPLICATE_IN_TENANT`)
    - `whatsapp_eligibility` (`UNKNOWN`, `ELIGIBLE_OBSERVED`, `DELIVERY_FAILED`, `NOT_ON_WHATSAPP`)
    - `consent_status` (`VERIFIED`, `MISSING`, `WITHDRAWN`, `EXPIRED`, `UNDER_REVIEW`)
    - `is_suppressed` (boolean, synced with `suppression_list`)
  - Indexes: `(tenant_id, phone_e164)`, `(tenant_id, format_status, consent_status, is_suppressed)`, `(tenant_id, created_at DESC, id DESC)`.
- `contact_imports`: Tracks uploaded CSV/XLSX jobs (`id`, `tenant_id`, `uploaded_by_id`, `file_key`, `file_name`, `file_type`, `status`, `column_mapping` JSONB, `total_rows`, `processed_rows`, `valid_rows`, `invalid_rows`, `duplicate_rows`, `error_report_key`, timestamps).
- `contact_import_errors`: Row-level issues (`id`, `tenant_id`, `import_id`, `row_number`, `raw_data` JSONB, `error_code`, `error_message`).
- `contact_tags` & `contact_tag_assignments`: Normalized tagging per tenant.
- `contact_segments`: Saved filter definitions (`filter_criteria` JSONB) and cached estimate count.
- `contact_consent`: Auditable permission ledger (`id`, `tenant_id`, `contact_id`, `consent_source`, `consent_date`, `consent_purpose`, `business_identity`, `evidence_url_or_ref`, `message_category`, `status` [`VERIFIED`, `MISSING`, `WITHDRAWN`, `EXPIRED`, `UNDER_REVIEW`], `reviewed_by_id`, `reviewed_at`, `withdrawn_at`).
- `suppression_list`: Tenant opt-out & do-not-contact registry (`id`, `tenant_id`, `phone_e164`, `reason`, `source` [`INBOUND_OPT_OUT`, `MANUAL`, `IMPORT`, `COMPLIANCE`], `keyword_matched`, `created_at`, `UNIQUE(tenant_id, phone_e164)`).

### Templates & WhatsApp Integration
- `whatsapp_accounts`: WABA & Phone Number metadata (`id`, `tenant_id`, `waba_id`, `phone_number_id`, `display_phone_number`, `verified_name`, `mode` [`MOCK`, `LIVE`], `connection_status`, `quality_rating`, `last_tested_at`, `last_error`).
- `integration_credentials`: Encrypted secrets (`id`, `tenant_id`, `whatsapp_account_id`, `provider`, `encrypted_payload`, `iv`, `auth_tag`, `key_version`, `rotated_at`). Never returned to frontend or AI.
- `whatsapp_webhook_events`: Idempotent raw event store (`id`, `tenant_id`, `whatsapp_account_id`, `external_event_id`, `event_type`, `signature_valid`, `is_simulated`, `payload` JSONB, `processing_status`, `error_message`, `received_at`, `processed_at`).
- `templates`: Branded WhatsApp template header (`id`, `tenant_id`, `whatsapp_account_id`, `name`, `category` [`MARKETING`, `UTILITY`, `AUTHENTICATION`], `language`, `brand_logo_url`, `brand_color`, `approval_status` [`DRAFT`, `PENDING`, `APPROVED`, `REJECTED`], `meta_template_id`, `active_version_id`, timestamps).
- `template_versions`: Immutable versions (`id`, `tenant_id`, `template_id`, `version_number`, `header_type`, `header_content`, `body_text`, `footer_text`, `buttons` JSONB, `variables` JSONB, `created_by_id`, `created_at`).

### Campaigns & Message Telemetry
- `campaigns`:
  - `id`, `tenant_id`, `whatsapp_account_id`, `template_id`, `template_version_id`, `segment_id`, `name`, `objective`, `language`, `variable_mapping` JSONB, `timezone`, `scheduled_at`.
  - Lifecycle `status`: `DRAFT`, `COMPLIANCE_CHECK`, `READY_FOR_APPROVAL`, `APPROVED`, `SCHEDULED`, `PROCESSING`, `PAUSED`, `COMPLETED`, `CANCELLED`, `FAILED`.
  - Human approval fields: `approved_by_id`, `approved_at`, `approval_notes`.
  - Denormalized real event counters: `total_audience`, `eligible_count`, `excluded_count`, `accepted_count`, `delivered_count`, `read_count`, `reply_count`, `failed_count`.
- `campaign_recipients`:
  - Snapshotted target list per campaign (`id`, `tenant_id`, `campaign_id`, `contact_id`, `phone_e164`, `eligibility_status` [`ELIGIBLE`, `EXCLUDED_NO_CONSENT`, `EXCLUDED_SUPPRESSED`, `EXCLUDED_INVALID_FORMAT`], `send_status`, `idempotency_key` UNIQUE, `resolved_variables` JSONB).
- `messages`:
  - Outbound & inbound WhatsApp message log (`id`, `tenant_id`, `whatsapp_account_id`, `campaign_id`, `campaign_recipient_id`, `contact_id`, `direction` [`OUTBOUND`, `INBOUND`], `message_type`, `provider_mode` [`MOCK`, `LIVE`], `external_message_id`, `idempotency_key`, `status` [`QUEUED`, `ACCEPTED`, `SENT`, `DELIVERED`, `READ`, `FAILED`, `RECEIVED`], `error_code`, `error_message`, `sent_at`, `delivered_at`, `read_at`, timestamps).
- `message_events`: Immutable append-only event stream (`id`, `tenant_id`, `message_id`, `event_type`, `is_simulated`, `raw_status`, `event_timestamp`, `metadata` JSONB).

### AI Agents & Knowledge Base
- `ai_agents`: Tenant configuration for `CAMPAIGN_INTELLIGENCE` and `CUSTOMER_SUPPORT` (`id`, `tenant_id`, `agent_type`, `name`, `description`, `is_enabled`, `system_instructions`, `languages` JSONB, `tone`, `operating_hours` JSONB, `escalation_rules` JSONB, timestamps).
- `knowledge_documents`: Tenant FAQs, catalogues, policies (`id`, `tenant_id`, `agent_id`, `title`, `doc_type` [`FAQ`, `CATALOGUE`, `POLICY`, `UPLOAD`], `content_text`, `storage_key`, `is_approved`, `status`, timestamps).
- `ai_conversations`: Both Campaign Agent sessions & Customer Support threads (`id`, `tenant_id`, `agent_id`, `contact_id`, `user_id`, `channel` [`DASHBOARD`, `WHATSAPP`], `status` [`ACTIVE`, `ESCALATED_TO_HUMAN`, `RESOLVED`, `CLOSED`], `assigned_user_id`, `lead_category`, `escalated_at`, timestamps).
- `ai_messages`: Individual turns (`id`, `tenant_id`, `conversation_id`, `sender_type` [`USER`, `CONTACT`, `AI_AGENT`, `HUMAN_AGENT`], `content`, `structured_output` JSONB, `token_usage` JSONB, `model_used`, `error_message`, `created_at`).

### Billing, Usage & Audit
- `plans`: `Starter`, `Growth`, `Business`, `Agency` (`id`, `code`, `name`, `monthly_price_cents`, `annual_price_cents`, `max_users`, `max_contacts`, `max_ai_tokens_monthly`, `max_campaigns_monthly`, `features` JSONB, `is_active`).
- `subscriptions`: Tenant subscription state (`id`, `tenant_id`, `plan_id`, `billing_cycle`, `status` [`TRIALING`, `ACTIVE`, `PAST_DUE`, `GRACE_PERIOD`, `CANCELLED`], `current_period_start`, `current_period_end`, `grace_period_ends_at`, `external_subscription_id`).
- `usage_records`: Metered usage per billing window (`id`, `tenant_id`, `metric` [`CONTACTS_STORED`, `MESSAGES_SENT`, `AI_TOKENS`, `CAMPAIGNS_RUN`], `quantity`, `period_start`, `period_end`, `recorded_at`).
- `invoices`: SaaS billing & test payment records (`id`, `tenant_id`, `subscription_id`, `invoice_number`, `amount_cents`, `currency`, `status` [`DRAFT`, `OPEN`, `PAID`, `VOID`], `provider`, `provider_mode` [`TEST`, `LIVE`], `external_payment_id`, `paid_at`, `line_items` JSONB). Note: Meta messaging pass-through charges are tracked separately from SaaS plan fees.
- `audit_logs`: Immutable security & compliance audit trail (`id`, `tenant_id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `ip_address`, `user_agent`, `metadata` JSONB, `created_at`).

---

## 3. Backup & Data Retention Strategy

- **Automated Backups**: `infrastructure/deployment/backup.sh` executes `pg_dump --format=custom --compress=9`, optionally encrypts via OpenSSL/GPG, uploads to S3/MinIO `backups/` prefix, and verifies archive integrity.
- **Retention Policy**:
  - Each tenant has `data_retention_days` (default 365 days for logs/webhook payloads).
  - Soft-deleted contacts (`deleted_at IS NOT NULL`) are permanently purged after the tenant retention window, while `suppression_list` hashes/E.164 opt-out records are retained to legally honor opt-out preferences unless an explicit regulatory erasure is executed.
