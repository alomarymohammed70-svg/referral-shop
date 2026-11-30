# Staging Readiness Report — Phase 12-C-4

> **Baseline:** `main` @ `3e60f4a8f6906414e0d5fd1909ec5c5e8662caa0` (`HEAD == origin/main`)
> **Scope:** Staging infrastructure planning, readiness verification, E2E test plan, and operator action checklist. No production resources, secrets, or migrations were touched.

---

## 1. Current Architecture

The repository implements the following architecture without changes:

```text
apps/web      (Next.js 15, port 3000, apps/web/Dockerfile)
apps/admin    (Next.js 15, port 3001, apps/admin/Dockerfile)
apps/api      (NestJS + Fastify, Node 22, port 4000, Dockerfile)
apps/worker   (Foundation job runner, apps/worker)
apps/mobile   (Flutter Android client, apps/mobile)
PostgreSQL 17 (Migrations 0001..0013, btree_gist, pgcrypto)
Redis         (Rate limiting via @fastify/rate-limit & AuthRateLimitService)
Object Storage(S3-compatible via ProductionObjectStorage)
SMS Provider  (HTTPS JSON webhook via SmsOtpProvider)
```

---

## 2. Staging Architecture & Isolation

Staging mirrors Production topology while remaining **100% isolated** from Production data, credentials, and domains:

```text
Staging Domain (staging.<domain>)
      |
      +---- API            (https://api-staging.<domain> -> apps/api :4000)
      +---- Web            (https://staging.<domain> -> apps/web :3000)
      +---- Admin          (https://admin-staging.<domain> -> apps/admin :3001)
      +---- PostgreSQL     (Isolated Neon staging project/branch, PG 17)
      +---- Redis          (Isolated Upstash staging Redis, rediss://)
      +---- Object Storage (Isolated R2 bucket: referralshop-staging -> https://cdn-staging.<domain>)
      +---- SMS            (Isolated Staging SMS webhook/sandbox endpoint)
      +---- Monitoring     (Better Stack staging monitor + Sentry staging environment)
```

### Isolation Guarantees
- Staging **never** connects to Production PostgreSQL, Production Redis, or the Production R2 bucket.
- Staging uses its own distinct `SESSION_SECRET`, `OTP_HASH_SECRET`, `SMS_API_KEY`, and R2 access keys.
- Staging Web/Admin are built with `NEXT_PUBLIC_API_URL=https://api-staging.<domain>/api`.
- Staging Mobile builds use `--dart-define=API_BASE_URL=https://api-staging.<domain>`.

---

## 3. Component Readiness Matrix

| Component | Staging Requirement | Current Status | Missing |
|---|---|---|---|
| **Domain / DNS** | `api-staging.`, `staging.`, `admin-staging.`, `cdn-staging.` + TLS | DNS/TLS design ready | Domain registration & Cloudflare DNS records |
| **PostgreSQL** | PG 17, `btree_gist`, SSL (`DATABASE_SSL=true`), migrations `0001`–`0013` | Migrations & `db:migrate` ready | External Neon staging database |
| **Redis** | TLS `rediss://`, auth, isolated instance | `ioredis` + startup check ready | External Upstash staging Redis |
| **Object Storage** | S3-compatible staging bucket + HTTPS `STORAGE_PUBLIC_BASE_URL` | `ProductionObjectStorage` ready | External R2 `referralshop-staging` bucket & keys |
| **API** | `NODE_ENV=production`, `TRUST_PROXY=true`, HTTPS CORS/cookies, `SWAGGER_ENABLED=false` | `Dockerfile` & `env.ts` ready | Render/Railway staging service + secret env vars |
| **Web** | Built with `NEXT_PUBLIC_API_URL=https://api-staging.<domain>/api`, HTTPS | `apps/web/Dockerfile` ready | Render/Railway staging service |
| **Admin** | Built with `NEXT_PUBLIC_API_URL=https://api-staging.<domain>/api`, RBAC/CSRF | `apps/admin/Dockerfile` ready | Render/Railway staging service |
| **SMS** | `OTP_PROVIDER=sms`, HTTPS `SMS_WEBHOOK_URL`, Bearer `SMS_API_KEY` | `SmsOtpProvider` ready | Staging SMS webhook / sandbox adapter |
| **Monitoring** | Uptime probe on `/api/health`, error tracking | `/api/health` ready | Better Stack & Sentry staging projects |
| **Mobile** | `--dart-define=API_BASE_URL=https://api-staging.<domain>`, staging keystore | `api_endpoints.dart` & Gradle ready | Staging keystore + signed APK/AAB build |

---

## 4. Required External Accounts

1. **Cloudflare** (Domain/DNS/TLS + R2 Object Storage + optional Worker for Staging SMS adapter)
2. **Render** or **Railway** (Container hosting for `api-staging`, `web-staging`, `admin-staging`)
3. **Neon** (Managed PostgreSQL 17 staging database)
4. **Upstash** (Managed TLS Redis staging instance)
5. **SMS Provider** (Infobip/Twilio/local Yemen gateway, or a Staging-only Cloudflare Worker sink for safe QA OTP testing)
6. **Better Stack** & **Sentry** (Staging uptime and error monitoring)

---

## 5. Required Staging Secrets (Generate Fresh — Never Reuse Production)

- `SESSION_SECRET` (>= 32 chars, >= 8 unique chars, distinct from `OTP_HASH_SECRET`)
- `OTP_HASH_SECRET` (>= 32 chars, >= 8 unique chars, distinct from `SESSION_SECRET`)
- `DATABASE_URL` (Neon staging connection string; must NOT contain `referralshop_dev` or Production host)
- `REDIS_URL` (Upstash staging `rediss://` URL)
- `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` (R2 staging-scoped token)
- `SMS_API_KEY` (Staging-only bearer secret for `SMS_WEBHOOK_URL`)
- Staging Android keystore (`key.properties` or `ANDROID_KEYSTORE_*` for internal QA APK/AAB)

---

## 6. Required DNS Records (Staging)

| Subdomain | Target | TLS |
|---|---|---|
| `staging.<domain>` | Staging Web service | Full (Strict) HTTPS |
| `api-staging.<domain>` | Staging API service | Full (Strict) HTTPS |
| `admin-staging.<domain>` | Staging Admin service | Full (Strict) HTTPS |
| `cdn-staging.<domain>` | `referralshop-staging` R2 bucket | Cloudflare Universal SSL |

---

## 7. PostgreSQL Staging Setup

- **Version:** PostgreSQL 17 (Neon free/staging tier).
- **Extensions:** `btree_gist` ([0002_products_catalog.sql](file:///d:/ReferralShop-Antigravity/database/migrations/0002_products_catalog.sql)) and `pgcrypto` / `gen_random_uuid()` ([0001_auth_foundation.sql](file:///d:/ReferralShop-Antigravity/database/migrations/0001_auth_foundation.sql)).
- **SSL:** `DATABASE_SSL=true` (`pg.Pool` enforces `{ rejectUnauthorized: true }`).
- **Connection Pooling:** `max: 10` per API instance ([database.service.ts](file:///d:/ReferralShop-Antigravity/apps/api/src/database/database.service.ts)).
- **Migrations:** Run `pnpm --filter @referralshop/api db:migrate` (`0001`–`0013`) and `pnpm --filter @referralshop/api db:check` before starting Staging API.

---

## 8. Redis Staging Setup

- **Endpoint:** Upstash staging `rediss://:<password>@<host>:6379` (TLS + auth).
- **Behavior:** `ioredis` uses `connectTimeout: 1500`, `enableOfflineQueue: false`, `maxRetriesPerRequest: 1`, bounded reconnect (10 retries, 100ms–3000ms).
- **Rate Limiting:** `@fastify/rate-limit` sets `skipOnError: false` ([main.ts](file:///d:/ReferralShop-Antigravity/apps/api/src/main.ts#L53-L59)), so Redis must stay reachable for Staging API requests to succeed.

---

## 9. Object Storage Staging Setup

- **Provider:** `STORAGE_PROVIDER=s3` (Cloudflare R2).
- **Bucket:** Dedicated `referralshop-staging` bucket (separate from Production).
- **Vars:** `STORAGE_ENDPOINT` (`https://...`), `STORAGE_REGION=auto` (or `us-east-1`), `STORAGE_BUCKET=referralshop-staging`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_BASE_URL=https://cdn-staging.<domain>`.

---

## 10. SMS Staging Setup

Contract in [otp.provider.ts](file:///d:/ReferralShop-Antigravity/apps/api/src/auth/otp.provider.ts):
`POST <SMS_WEBHOOK_URL>` with `Authorization: Bearer <SMS_API_KEY>` and JSON `{ "to", "code", "senderId?" }`.

**Recommended Staging Approach:**
- Deploy a **Staging-only webhook adapter** (e.g., Cloudflare Worker) that:
  1. Verifies `Authorization: Bearer <SMS_API_KEY>`.
  2. Either forwards OTPs **only** to an allowlist of QA `+967` test numbers via your SMS provider, **or** stores the latest test OTP in an authenticated staging-only test sink for E2E QA without burning Production SMS balance.
- Never reuse Production `SMS_API_KEY` or unguarded Production SMS sender routes in Staging.

---

## 11. API Deployment Requirements (Staging)

- `NODE_ENV=production` (required by `env.ts` to test real production guards)
- `TRUST_PROXY=true` (behind Render/Cloudflare reverse proxy)
- `CORS_ORIGINS=https://staging.<domain>,https://admin-staging.<domain>`
- `PUBLIC_WEB_ORIGIN=https://staging.<domain>`
- `PUBLIC_ADMIN_ORIGIN=https://admin-staging.<domain>`
- `SESSION_COOKIE_SECURE=true`, `SWAGGER_ENABLED=false`
- Health probe on `GET /api/health`; graceful `SIGTERM` shutdown disconnects Redis cleanly.
- **No code blocker found.**

---

## 12. Web Deployment Requirements (Staging)

- Build [apps/web/Dockerfile](file:///d:/ReferralShop-Antigravity/apps/web/Dockerfile) with `--build-arg NEXT_PUBLIC_API_URL=https://api-staging.<domain>/api`.
- Validated by [apps/web/app/auth.ts](file:///d:/ReferralShop-Antigravity/apps/web/app/auth.ts): rejects `localhost`, `127.0.0.1`, `::1`, and `http://` in `NODE_ENV=production`.
- **No code blocker found.**

---

## 13. Admin Deployment Requirements (Staging)

- Build [apps/admin/Dockerfile](file:///d:/ReferralShop-Antigravity/apps/admin/Dockerfile) with `--build-arg NEXT_PUBLIC_API_URL=https://api-staging.<domain>/api`.
- Enforces RBAC, CSRF origin checks, and HTTPS-only API URL ([apps/admin/app/auth.ts](file:///d:/ReferralShop-Antigravity/apps/admin/app/auth.ts)).
- Bootstrap initial Staging `system_owner` in `user_roles` after first registration.
- **No code blocker found.**

---

## 14. Monitoring (Staging)

- **Better Stack:** Monitor `https://api-staging.<domain>/api/health`, `https://staging.<domain>`, and `https://admin-staging.<domain>` every 3–5 minutes; alert on non-200 or SSL expiry.
- **Sentry:** Configure `environment: staging` for API/Web/Admin error capture and deploy failure notifications.

---

## 15. E2E Staging Test Plan

Execute against live Staging (`https://staging.<domain>`, `https://admin-staging.<domain>`, `https://api-staging.<domain>`, and Staging Mobile APK):

1. **Authentication:** Registration, SMS OTP request/verify, login, `Set-Cookie` session persistence, logout, expired/invalid session rejection.
2. **Catalog:** Product listing, product details, product image rendering from `https://cdn-staging.<domain>`.
3. **Cart:** Add item, update quantity, remove item, empty/validation states.
4. **Orders:** Create order, `Idempotency-Key` replay safety, Admin approval, rejection, completion, cancellation, cross-user IDOR protection (`403`/`404`).
5. **Referral:** Verify L1 = 20%, L2 = 10%, L3 = 5%, >3 levels = 0%, self-referral rejected, sponsor immutable after registration.
6. **Wallet:** Commission credit on completion/release, ledger entry consistency, available/pending balance math.
7. **Withdrawals:** Minimum `10,000 YER` enforcement, insufficient balance rejection, idempotency, Admin approval -> transfer -> failure -> compensating credit.
8. **Notifications:** Unread count, mark single notification read, mark all read.
9. **Admin & Security:** RBAC (`system_owner`, `finance_admin`, `operations_admin`, `catalog_admin`), audit log recording, dual-control checks, CORS/CSRF rejection on unauthorized origins.

---

## 16. Security Checklist

- [x] Zero production secrets in repository
- [x] Zero hardcoded passwords or API keys
- [x] Zero `localhost` or `http://` URLs in `.env.production.example` or Dockerfiles
- [x] Zero debug-only release signing in Android Gradle (`build.gradle.kts`)
- [x] `.env`, `.env.*`, `key.properties`, `*.jks`, `*.keystore` gitignored
- [ ] Verify Staging env vars point **only** to Staging DB/Redis/R2/SMS (verify at provisioning time)

---

## 17. Backup / Restore Test Plan (Staging Only)

1. Populate Staging PostgreSQL with realistic test users, orders, ledger entries, and withdrawals.
2. Trigger a manual snapshot / Neon branch checkpoint (`Create backup`).
3. Create an isolated Neon restore branch (`Create isolated restore target`).
4. Restore to the checkpoint timestamp (`Restore`).
5. Run `pnpm --filter @referralshop/api db:check` and verify table counts, ledger balances, and `0001`–`0013` migration records (`Run integrity checks` & `Verify migrations/data`).
6. Delete the temporary restore branch after verification. **Never run against Production.**

---

## 18. Staging Deployment Order

1. Create external accounts (Cloudflare, Neon, Upstash, Render/Railway, Better Stack, Sentry).
2. Configure Staging DNS subdomains (`staging`, `api-staging`, `admin-staging`, `cdn-staging`).
3. Provision Neon Staging PG 17 + run `db:migrate` (`0001`–`0013`).
4. Provision Upstash Staging Redis (`rediss://...`).
5. Provision R2 `referralshop-staging` bucket + HTTPS custom domain.
6. Deploy Staging SMS webhook adapter.
7. Deploy `api-staging` -> verify `GET /api/health`.
8. Deploy `web-staging` & `admin-staging` -> bootstrap `system_owner`.
9. Configure Better Stack + Sentry staging monitors.
10. Build Staging Mobile APK/AAB and execute Section 15 E2E Test Plan.

---

## 19. Blockers & Exact Actions Required From User

- **Code Blockers:** None.
- **External Provisioning Blockers (Cannot be automated without your accounts/credentials):**

```text
ACTION REQUIRED FROM USER
1. Register/choose your domain and connect it to Cloudflare DNS.
2. Create Neon account -> create a Staging PostgreSQL 17 project -> copy DATABASE_URL.
3. Create Upstash account -> create a Staging Redis database -> copy REDIS_URL (rediss://).
4. In Cloudflare R2 -> create bucket `referralshop-staging`, bind `cdn-staging.<domain>`, generate R2 API keys.
5. Create Render (or Railway) account -> prepare 3 Docker services (api-staging, web-staging, admin-staging).
6. Choose Staging SMS method (Infobip/Twilio allowlisted test numbers or Cloudflare Worker OTP sink).
7. Create Better Stack & Sentry accounts for Staging monitoring.
```

---

## 20. Go / No-Go Recommendation

- **Local Repository & Packaging Readiness:** **GO** (all code, Dockerfiles, env templates, and local quality gates pass).
- **Live Staging Environment Status:** **NO-GO until user provisions the external Staging services listed in Section 19.**
