# Production Deployment Guide

This guide covers deploying Referral Shop (`apps/api`, `apps/web`, `apps/admin`, and `apps/mobile`) to production.

## 1. Infrastructure Dependencies

Provision the following managed services before deploying applications:
1. **PostgreSQL 17** (with `btree_gist` and `pgcrypto` extensions, TLS enabled, automated backups + WAL/PITR)
2. **Redis** (TLS `rediss://` + password auth, high-availability failover; API rate limiting fails closed if Redis is unavailable)
3. **S3-Compatible Object Storage + HTTPS CDN** (for product images; `LocalObjectStorage` is forbidden in production)
4. **SMS OTP Webhook Provider** (`POST` JSON `{ to, code, senderId? }` with `Authorization: Bearer <SMS_API_KEY>`)
5. **DNS & TLS Reverse Proxy / Load Balancer** routing:
   - `https://api.<domain>` -> `apps/api` (port `4000`)
   - `https://<domain>` -> `apps/web` (port `3000`)
   - `https://admin.<domain>` -> `apps/admin` (port `3001`)

## 2. Provisioning & Migration Order

1. Provision DNS, TLS certificates, PostgreSQL 17, Redis, S3 bucket, and SMS provider credentials.
2. Run database migrations (`0001` through `0013`) against the production database **before** starting `apps/api`:
   ```bash
   DATABASE_URL="postgresql://<user>:<password>@<host>:5432/<db>" \
   DATABASE_SSL=true \
   pnpm --filter @referralshop/api db:migrate
   ```
3. Verify connectivity with:
   ```bash
   pnpm --filter @referralshop/api db:check
   ```

## 3. Environment Configuration

Use the production templates (placeholders only — supply real values via your secret manager):
- API: [apps/api/.env.production.example](file:///d:/ReferralShop-Antigravity/apps/api/.env.production.example)
- Web: [apps/web/.env.production.example](file:///d:/ReferralShop-Antigravity/apps/web/.env.production.example)
- Admin: [apps/admin/.env.production.example](file:///d:/ReferralShop-Antigravity/apps/admin/.env.production.example)

Key production requirements enforced at startup/build:
- `NODE_ENV=production`, `DATABASE_SSL=true`, `TRUST_PROXY=true`, `SESSION_COOKIE_SECURE=true`, `SWAGGER_ENABLED=false`
- `OTP_PROVIDER=sms`, `STORAGE_PROVIDER=s3`
- `SESSION_SECRET` and `OTP_HASH_SECRET` >= 32 chars, >= 8 unique chars, non-placeholder, and distinct
- All origins (`PUBLIC_WEB_ORIGIN`, `PUBLIC_ADMIN_ORIGIN`, `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_BASE_URL`, `SMS_WEBHOOK_URL`) must use `https://`

## 4. Application Deployments

### API (`apps/api`)
Build from repository root using [Dockerfile](file:///d:/ReferralShop-Antigravity/Dockerfile):
```bash
docker build -t referralshop-api:latest -f Dockerfile .
```
Run with production environment variables injected from your secret manager, exposing port `4000` behind your TLS reverse proxy (`TRUST_PROXY=true`).

### Web (`apps/web`)
Build from repository root using [apps/web/Dockerfile](file:///d:/ReferralShop-Antigravity/apps/web/Dockerfile), passing `NEXT_PUBLIC_API_URL` at build time:
```bash
docker build -t referralshop-web:latest \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api \
  -f apps/web/Dockerfile .
```
Serve port `3000` behind TLS at `https://<domain>`.

### Admin (`apps/admin`)
Build from repository root using [apps/admin/Dockerfile](file:///d:/ReferralShop-Antigravity/apps/admin/Dockerfile), passing `NEXT_PUBLIC_API_URL` at build time:
```bash
docker build -t referralshop-admin:latest \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api \
  -f apps/admin/Dockerfile .
```
Serve port `3001` behind TLS at `https://admin.<domain>`.

### Mobile (`apps/mobile`)
Follow [docs/mobile-release.md](file:///d:/ReferralShop-Antigravity/docs/mobile-release.md) to build and sign the Android AAB/APK with `--dart-define=API_BASE_URL=https://api.<domain>`.

## 5. First `system_owner` Bootstrap

1. Register the initial operator account via the normal auth flow (`POST /api/auth/register` + OTP verification) so password hashing and phone verification are completed cleanly.
2. Promote that user to `system_owner` in PostgreSQL:
   ```sql
   INSERT INTO user_roles (user_id, role_key)
   SELECT id, 'system_owner'
   FROM users
   WHERE phone_number_e164 = '<operator-phone-e164>'
   ON CONFLICT (user_id, role_key) DO NOTHING;
   ```
3. Sign in to `https://admin.<domain>` and verify `system_owner` permissions.

## 6. Post-Deploy Smoke Tests

1. **API Health:** `curl -f https://api.<domain>/api/health` returns `{"status":"ok","service":"api","stage":"foundation"}`.
2. **Swagger Disabled:** `https://api.<domain>/docs` returns `404`.
3. **Web & Admin:** Both load over `https://` with no mixed-content or CORS errors.
4. **SMS OTP:** Request OTP on a test phone number and confirm delivery + verification.
5. **Object Storage:** Upload a product image in Admin and confirm it loads from `STORAGE_PUBLIC_BASE_URL` over `https://`.
6. **Mobile:** Install release build on a device and verify login, catalog, and image rendering against `https://api.<domain>`.

## 7. Rollback Considerations

- **Application Rollback:** Keep previous container tags (`api`, `web`, `admin`) immutable in your registry so you can redeploy the prior image tag immediately.
- **Database Rollback:** Migrations are forward-only (`BEGIN...COMMIT`). Always take a managed PostgreSQL snapshot before running `db:migrate` on a new release, and use PITR/snapshot restore if a schema change must be reverted.
- **Mobile Rollback:** Google Play staged rollouts (e.g., 5% -> 25% -> 100%) allow halting rollout if client regressions appear.
