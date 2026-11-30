# Local Staging Simulation Runbook (`docker-compose.staging.yml`)

This runbook documents how to run a full, isolated **Local Staging Simulation** using Docker Compose without external cloud accounts, paid services, or production credentials.

---

## 1. Prerequisites
- Docker Engine & Docker Compose v2+ (`docker compose version`)
- Node.js >= 22 & pnpm (`corepack pnpm --version`)
- Ports `15432`, `16379`, `14000`, `13000`, `13001`, and `1443` free on the host (isolated from local dev ports `5432`, `6379`, `4000`, `3000`, `3001`).

## 2. Start Commands
Build and start the full Local Staging stack:
```bash
docker compose -f docker-compose.staging.yml up -d --build
```

Check container health:
```bash
docker compose -f docker-compose.staging.yml ps
```

## 3. Environment Configuration
All Local Staging environment variables are isolated in [docker-compose.staging.yml](file:///d:/ReferralShop-Antigravity/docker-compose.staging.yml):
- **Database:** `referralshop_staging` on port `15432` (separate from dev `referralshop`)
- **Redis:** `redis://redis:6379` on port `16379`
- **API:** `TRUST_PROXY=true`, `SWAGGER_ENABLED=false`, local-only `SESSION_SECRET` / `OTP_HASH_SECRET`
- **Web & Admin:** Built with `NEXT_PUBLIC_API_URL=https://api.staging.localhost:1443/api`
- **Proxy (Caddy):** Terminates internal TLS on `https://*.staging.localhost:1443`

## 4. Database Initialization (Migrations `0001`–`0013`)
Run migrations against the isolated Local Staging database:
```bash
DATABASE_URL="postgresql://referralshop_staging:referralshop_staging_local_only@127.0.0.1:15432/referralshop_staging" \
DATABASE_SSL=false \
corepack pnpm --filter @referralshop/api db:migrate
```
Verify `btree_gist` and connection:
```bash
DATABASE_URL="postgresql://referralshop_staging:referralshop_staging_local_only@127.0.0.1:15432/referralshop_staging" \
DATABASE_SSL=false \
corepack pnpm --filter @referralshop/api db:check
```

## 5. Redis Initialization
Redis starts automatically via `referralshop-staging-redis` (`redis:7-alpine`, `--appendonly yes`). Verify connectivity:
```bash
docker exec referralshop-staging-redis redis-cli ping
```

## 6. API Startup
`referralshop-staging-api` runs `node apps/api/dist/main.js` on internal port `4000` (exposed at `http://127.0.0.1:14000` and `https://api.staging.localhost:1443`).
Verify health:
```bash
curl -k https://api.staging.localhost:1443/api/health
```

## 7. Worker Startup
`referralshop-staging-worker` runs `node apps/worker/dist/main.js` independently in its own container (`Referral Shop worker ready; no business jobs are registered in foundation stage.`).
`CommissionReleaseScheduler` runs inside `apps/api`, so running a single `api` container + `worker` container avoids duplicate scheduler execution.

## 8. Web Startup
`referralshop-staging-web` is built with `apps/web/Dockerfile` and `NEXT_PUBLIC_API_URL=https://api.staging.localhost:1443/api`.
Access via `https://web.staging.localhost:1443` (or `http://127.0.0.1:13000`).

## 9. Admin Startup
`referralshop-staging-admin` is built with `apps/admin/Dockerfile` and `NEXT_PUBLIC_API_URL=https://api.staging.localhost:1443/api`.
Access via `https://admin.staging.localhost:1443` (or `http://127.0.0.1:13001`).

## 10. Test Accounts (Local Staging Only)
Seeded locally for rehearsal only (never use in Production):
- `system_owner`, `system_manager`, `finance_employee`, `order_employee`, `product_manager`
- Normal users forming an L1 -> L2 -> L3 referral chain
- Sample products, orders, and wallet balances

## 11. E2E Flow Verified
1. Registration & SMS/Dev OTP verification
2. Login & `Set-Cookie` session persistence
3. Browse products & add to cart
4. Checkout (with `Idempotency-Key`)
5. Admin approval & order completion
6. Commission generation (L1=20%, L2=10%, L3=5%) & 7-day hold
7. Commission release -> wallet balance & immutable ledger
8. Withdrawal creation (min 10,000 YER, reservation) -> Admin approval -> failure -> compensating credit
9. Notifications & RBAC / IDOR / audit log checks

## 12. Troubleshooting
- **Port conflict:** Ensure `15432`, `16379`, `14000`, `13000`, `13001`, `1443` are not used by other containers.
- **Self-signed TLS warning in browser:** Caddy `tls internal` uses a local self-signed cert; accept it in browser or pass `-k` to `curl`.
- **Logs:** `docker compose -f docker-compose.staging.yml logs -f api worker web admin`

## 13. Shutdown
Stop containers while preserving Local Staging data:
```bash
docker compose -f docker-compose.staging.yml down
```

## 14. Reset Procedure
Destroy Local Staging containers and wipe all Local Staging DB/Redis volumes:
```bash
docker compose -f docker-compose.staging.yml down -v
```

## 15. Differences From Real Production
| Area | Local Staging Simulation | Real Production |
|---|---|---|
| **TLS Certs** | Caddy `tls internal` self-signed | Cloudflare / Managed CA TLS |
| **API `NODE_ENV`** | `development` (allows local Postgres/storage/OTP) | `production` (strict HTTPS, S3, SMS, SSL) |
| **PostgreSQL** | Local container (`DATABASE_SSL=false`) | Managed Neon PG 17 (`DATABASE_SSL=true`, PITR) |
| **Redis** | Local container (`redis://`) | Managed Upstash (`rediss://`, auth, HA) |
| **Object Storage** | `STORAGE_PROVIDER=local` | `STORAGE_PROVIDER=s3` (Cloudflare R2 + CDN) |
| **SMS / OTP** | `OTP_PROVIDER=development` | `OTP_PROVIDER=sms` (`SMS_WEBHOOK_URL` + `SMS_API_KEY`) |
