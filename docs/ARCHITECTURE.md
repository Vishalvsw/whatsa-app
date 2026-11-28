# VSW Campaign AI — Architecture Overview (Phase 1)

## Runtime & Persistence
- **Preview & Managed Web**: Vite + React 19 + Tailwind CSS v4 + shadcn/ui + Express (`/api/v1`) + Socket.IO running on port `3000` (`tsx server.ts`).
- **Cloud Database & Auth**: Firebase Firestore (with hardened `firestore.rules` and `firebase-blueprint.json`) + Firebase Authentication (Google SSO), paired with Express server-side session cookies, CSRF validation, and `.data/vsw-platform.json` + `.data/vsw-mvp.json` persistent backing in the sandbox container.
- **PWA**: `vite-plugin-pwa` with Workbox precaching, standalone manifest (`VSW AI`), 192/512/maskable/Apple PNG icons, in-app install prompt, and offline status indicator.

## Monorepo Boundaries
- `packages/types/` — Shared domain types & RBAC role types.
- `packages/validation/` — Zod schemas shared by client forms and API validators.
- `packages/shared/` — RBAC permission matrix, industry metadata, plan catalog, timezone helpers.
- `apps/api/src/` — Modular Express routers (`auth`, `workspaces`), security/RBAC/rate-limit middleware, audit logging.
- `apps/webhook/src/` — Meta WhatsApp webhook challenge and HMAC-SHA256 signature verification.
- `apps/worker/src/` — Queue adapter for campaign and import jobs.
- `src/` — Responsive React SPA + PWA (`layouts/`, `pages/`, `contexts/`, `hooks/`, `components/`).
