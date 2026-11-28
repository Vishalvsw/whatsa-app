# VSW AI WhatsApp Campaign Manager — Deployment & Operations

## 1. Containerized Deployment Topology

All application components ship with multi-stage production Dockerfiles under `infrastructure/docker/`:
- `web.Dockerfile` (`apps/web` standalone Next.js build)
- `api.Dockerfile` (`apps/api` compiled Node.js server)
- `worker.Dockerfile` (`services/campaign-worker` BullMQ runner)
- `data-engine.Dockerfile` (`services/data-engine` Uvicorn/Gunicorn FastAPI)
- `ai-engine.Dockerfile` (`services/ai-engine` Uvicorn/Gunicorn FastAPI)

Orchestration for staging/single-node production is defined in `infrastructure/deployment/docker-compose.prod.yml` behind a TLS reverse proxy (Nginx/Caddy) routing:
- `/` → `web:3000`
- `/api/` and `/socket.io/` → `api:4000`
- `data-engine:8001` and `ai-engine:8002` remain on the private internal Docker network (never exposed publicly).

---

## 2. Database Migrations & Zero-Downtime Rollouts

1. Run `prisma migrate deploy` as an explicit release step before rolling out new `api` / `campaign-worker` replicas.
2. Back up PostgreSQL prior to every schema migration (`infrastructure/deployment/backup.sh`).
3. Ensure Redis persistence (`appendonly yes`) is enabled so BullMQ scheduled campaigns and retry queues survive restarts.

---

## 3. Monitoring, Logging & Health Checks

- **Structured JSON Logs**: Pino in `apps/api` and `services/campaign-worker`; structured JSON logging in Python FastAPI services with `request_id`, `tenant_id`, and `job_id`.
- **Health Endpoints**:
  - `GET /api/v1/health` (checks Postgres + Redis + Data Engine + AI Engine reachability)
  - `GET /health` on `data-engine` and `ai-engine`
- **Dead-Letter Queue (DLQ)**: Failed campaign sends after max exponential-backoff retries move to `message-send-dlq` and surface in both the Tenant Campaign error view and Super Admin Failed Jobs monitor.

---

## 4. Automated Backup & Recovery

- `infrastructure/deployment/backup.sh`: Daily compressed `pg_dump` snapshot + upload to S3 `backups/` bucket with 30-day lifecycle retention.
- `infrastructure/deployment/restore.sh`: Verified restore procedure into clean PostgreSQL instance followed by `prisma migrate status`.
