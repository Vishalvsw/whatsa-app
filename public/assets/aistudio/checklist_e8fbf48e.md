# VSW AI WhatsApp Campaign Manager — Implementation Checklist

## Phase 1: Workspace Inspection & Architecture
- [x] Inspect existing workspace files
- [x] Define full hybrid monorepo architecture & service boundaries (`docs/architecture.md`)
- [x] Design normalized 31+ table PostgreSQL schema & RLS strategy (`docs/database.md`)
- [x] Document REST, WebSocket & internal Python/Node contracts (`docs/api.md`)
- [x] Document security, setup & deployment specifications (`docs/security.md`, `docs/setup.md`, `docs/deployment.md`)
- [ ] Verify local toolchains (`node`, `pnpm`, `python`, `docker`, `postgres`, `redis`) once terminal PATH is resolved

## Phase 2: Monorepo Foundation & Shared Contracts
- [ ] Initialize root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.env.example`, `.gitignore`
- [ ] Build `packages/shared-types`, `packages/validation`, `packages/utilities`
- [ ] Create `database/prisma/schema.prisma` (all 31+ tables, indexes, constraints), initial migration & RLS SQL, and seed script
- [ ] Scaffold `apps/api`, `apps/web`, `services/campaign-worker`, `services/data-engine`, `services/ai-engine`
- [ ] Configure `infrastructure/docker/docker-compose.yml` (Postgres, Redis, MinIO) and verify all services boot

## Phase 3: Authentication, Multi-Tenant SaaS & Super Admin
- [ ] Registration, login, refresh rotation, logout, email verification, forgot/reset password
- [ ] 7-role RBAC + strict server-side `tenant_members` authorization + PostgreSQL RLS context middleware
- [ ] Tenant creation, tenant switching, team invitations, member role management
- [ ] Enterprise SaaS UI shell (VSW Data Solutions branding, 15-item sidebar, light/green theme)
- [ ] Super Admin dashboard (businesses, suspend/reactivate, plans, health, audit logs, announcements)

## Phase 4: Contact Intelligence, Consent & Compliance
- [ ] Storage adapter (S3/MinIO + local fallback) and multipart CSV/XLSX upload with preview & column auto-detection
- [ ] Python `data-engine`: chunked 1M-row-capable streaming parser, E.164 normalization, duplicate & quality detection, batch DB loader, error CSV generator
- [ ] Contact list UI with cursor pagination, filtering, sorting, tags, and saved segments
- [ ] Consent & Compliance module: consent ledger, manual evidence review, automatic opt-out suppression (`STOP`/`UNSUBSCRIBE`), compliance dashboard report

## Phase 5: Official WhatsApp Business Integration
- [ ] AES-256-GCM encrypted `integration_credentials` storage
- [ ] Meta WhatsApp Cloud API adapter + clearly-labeled Mock WhatsApp adapter
- [ ] Integration settings UI (WABA ID, Phone Number ID, masked token, test connection, API error monitor)
- [ ] Webhook endpoint (`X-Hub-Signature-256` verification, idempotent storage, BullMQ `webhook-processor` for delivery/read/fail/inbound opt-out)

## Phase 6: Branded Template Builder & Campaign Engine
- [ ] Visual Branded Template Builder (logo, colors, header, body, footer, dynamic variables, CTA buttons, versions, Meta/Mock sync)
- [ ] Campaign workflow: Draft → Compliance validation → Preview → Explicit Human Approval → Scheduled → Processing → Completed/Paused/Failed
- [ ] BullMQ `campaign-scheduler`, `message-sender` (rate limits, retries, idempotency, DLQ), pause/resume/cancel
- [ ] Real-event Campaign Analytics dashboard (distinguishing zero vs. unknown vs. unavailable)

## Phase 7: AI Campaign Agent & AI Customer Support Agent
- [ ] Python `ai-engine` LangGraph workflows + configurable LLM provider + deterministic mock fallback
- [ ] VSW Campaign Intelligence Agent (real DB import/consent/campaign analysis, EN/HI/KN/MR drafts, never auto-launches)
- [ ] AI Customer Support Agent (inbound WhatsApp replies, knowledge base/FAQ/catalogue grounding, EN/HI/KN, operating hours, human escalation & takeover UI)
- [ ] AI Agent Control Center & Conversations inbox

## Phase 8: Subscription, Billing & Analytics Reporting
- [ ] Plans (`Starter`, `Growth`, `Business`, `Agency`), usage tracking & plan limit enforcement
- [ ] Subscription upgrade/downgrade, invoices, test-mode checkout flow
- [ ] Contact, Campaign, AI & Business Analytics dashboards + RBAC-gated CSV/XLSX exports

## Phase 9: Comprehensive Testing, Security Audit & Production Build
- [ ] Unit, integration, tenant-isolation, 100k+ batch import performance, and E2E workflow tests
- [ ] Security hardening verification & production Docker builds
- [ ] Final verification against all 20 MVP acceptance criteria
