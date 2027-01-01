# Document 9: Production Cutover & External Integrations Runbook

Follow this runbook to transition **Haven & Hearth** cleanly from `dev` to `prod` using [docker-compose.prod.yml](file:///d:/WorkSpace/homestay-platform/infra/docker-compose.prod.yml) and [.env.prod.example](file:///d:/WorkSpace/homestay-platform/.env.prod.example).

---

## 1. Fail-Fast Startup Contract (`SPRING_PROFILES_ACTIVE=prod`)

On boot in `prod` ([application-prod.yml](file:///d:/WorkSpace/homestay-platform/backend/src/main/resources/application-prod.yml) and [ProdSecurityValidator.java](file:///d:/WorkSpace/homestay-platform/backend/src/main/java/com/homestay/common/security/ProdSecurityValidator.java)), the Spring Boot backend aborts startup if any unsafe default exists:
- `AUTH_COOKIE_SECURE` must be `true`.
- `JWT_SECRET` must be >= 32 UTF-8 bytes without placeholder strings (`local-dev`, `changeme`, `replace-with`, `dev-secret`, `test-secret`).
- `RAZORPAY_ALLOW_STUB` is locked to `false`. When `APP_PAYMENTS_ONLINE_ENABLED=true` (default in `prod`), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are mandatory; set `APP_PAYMENTS_ONLINE_ENABLED=false` + `PROD_REQUIRE_OTP_DELIVERY_CHANNEL=false` for Phase 1 WhatsApp Concierge + Admin offline settlement (`POST /api/v1/admin/bookings/{code}/confirm-offline`) without requiring Razorpay or Meta Cloud OTP keys.
- `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and an `https://` CDN URL (`R2_PUBLIC_MEDIA_CDN_BASE_URL`, non-localhost) are mandatory.
- At least one live OTP channel (`WHATSAPP_API_URL` + `WHATSAPP_API_TOKEN`, or `OTP_SMS_API_URL` + `OTP_SMS_API_TOKEN`) is mandatory when `PROD_REQUIRE_OTP_DELIVERY_CHANNEL=true`; plaintext OTP codes are never logged in `prod`.
- `WHATSAPP_CONCIERGE_NUMBER` sets the Guest Storefront `wa.me/<digits>` Concierge destination served via `GET /api/v1/public/config`.
- `CORS_ALLOWED_ORIGINS` must explicitly list your HTTPS frontend origins (no `*` wildcard).

---

## 2. External Service Setup Checklist

### A. Cloudflare R2 Buckets (Public Media + Private KYC)
1. Create two **separate** R2 buckets (`StorageProperties` rejects identical bucket names):
   - **Public Media Bucket (`R2_PUBLIC_MEDIA_BUCKET`):** Connect a custom domain (e.g., `https://cdn.havenandhearth.in`), enable immutable browser caching (`Cache-Control: public, max-age=31536000, immutable` is written on upload), and configure CORS allowing `GET, HEAD` from `https://havenandhearth.in`.
   - **Private KYC Bucket (`R2_PRIVATE_KYC_BUCKET`):** Keep **all public access disabled**. Caretakers and admins access Guest KYC and checkout inspection photos strictly via 5-minute S3 pre-signed URLs issued by [CloudflareR2StorageAdapter.java](file:///d:/WorkSpace/homestay-platform/backend/src/main/java/com/homestay/common/storage/CloudflareR2StorageAdapter.java).
2. Create an R2 API token scoped **Object Read & Write** to only these two buckets and populate `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY`.
3. Set `PUBLIC_MEDIA_ORIGIN=https://cdn.havenandhearth.in` on the frontend container so [server.ts](file:///d:/WorkSpace/homestay-platform/frontend/src/server.ts) allows your R2 CDN in CSP `img-src`.

### B. Razorpay Live Gateway & Webhooks
1. Switch Razorpay Dashboard to **Live Mode**, generate `RAZORPAY_KEY_ID` (`rzp_live_*`) and `RAZORPAY_KEY_SECRET`.
2. Add a webhook pointing to `https://havenandhearth.in/api/v1/webhooks/razorpay` subscribed to `payment.captured`.
3. Save the webhook signing secret as `RAZORPAY_WEBHOOK_SECRET`. [RazorpayPaymentGatewayAdapter.java](file:///d:/WorkSpace/homestay-platform/backend/src/main/java/com/homestay/booking/service/RazorpayPaymentGatewayAdapter.java) verifies `X-Razorpay-Signature` with constant-time HMAC-SHA256.

### C. Meta WhatsApp Cloud API, OTP SMS & Transactional Email
1. Set `WHATSAPP_API_URL` (`https://graph.facebook.com/v20.0/<PHONE_NUMBER_ID>/messages`) and `WHATSAPP_API_TOKEN` for outbox booking notifications (`BOOKING_CONFIRMED`, `WHATSAPP_PAYMENT_LINK_CREATED`, `BOOKING_CANCELLED`, `CHECKIN_COMPLETED`, `CHECKOUT_COMPLETED`).
2. For Mobile OTP login: configure an approved Meta authentication template in `WHATSAPP_OTP_TEMPLATE` **or** configure an Indian DLT-registered SMS webhook endpoint via `OTP_SMS_API_URL` + `OTP_SMS_API_TOKEN` (consumed by [ExternalOtpDeliveryAdapter.java](file:///d:/WorkSpace/homestay-platform/backend/src/main/java/com/homestay/common/auth/ExternalOtpDeliveryAdapter.java)).
3. For transactional emails: configure `NOTIFICATION_EMAIL_FROM`, `EMAIL_API_URL`, and `EMAIL_API_KEY` (HTTPS Bearer JSON endpoint expecting `{ from, to, subject, text }`, dispatched by [NotificationDeliveryService.java](file:///d:/WorkSpace/homestay-platform/backend/src/main/java/com/homestay/notification/service/NotificationDeliveryService.java)).

### D. Database, Redis & RabbitMQ Operations
1. **PostgreSQL 16:** Keep `spring.jpa.hibernate.ddl-auto=validate` and Flyway enabled (`V1__init_schema.sql`, `V2__audit_hardening.sql`). Use managed PostgreSQL with `POSTGRES_SSLMODE=require` (`sslmode=verify-full` with CA truststore for strict MITM defense) and automated daily WAL/snapshot backups. Note: `prod` does **not** seed dev properties (`DevUttarakhandSeedRunner` is `@Profile("dev")` only).
2. **Redis 7:** Require authentication (`REDIS_PASSWORD`) and enable TLS (`REDIS_SSL_ENABLED=true`) if connecting outside an isolated VPC/bridge.
3. **RabbitMQ:** Monitor `homestay.notifications.dlq` for failed messages after 3 consumer retries, and monitor `outbox_events` rows with `status = 'FAILED'` after max publish retries.

---

## 3. Deployment, First Admin & Cutover Verification

1. Populate `.env.prod` from `.env.prod.example` and temporarily set `BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_EMAIL`, and a `>= 12`-character `BOOTSTRAP_ADMIN_PASSWORD` for first boot.
2. Start TLS termination in front of port `4200` (see [Caddyfile.prod.example](file:///d:/WorkSpace/homestay-platform/infra/Caddyfile.prod.example)) and run:
   ```powershell
   docker compose --env-file .env.prod -f infra/docker-compose.prod.yml up -d --build
   ```
3. Verify probes & security headers on live host:
   - Frontend health probe: `curl -fsS http://127.0.0.1:4200/healthz` -> `{"status":"ok"}`
   - Backend readiness probe (inside internal network): `GET /actuator/health/readiness` -> `200 UP`
   - Public HTTPS: verify `Strict-Transport-Security`, `Content-Security-Policy` (`nonce-`), `Cross-Origin-Opener-Policy: same-origin`, and `Cross-Origin-Resource-Policy: same-origin`.
4. Sign in to `https://havenandhearth.in/login` as the bootstrap `ADMIN`, onboard real properties/units/tax rules/caretakers in `/admin`, clear `BOOTSTRAP_ADMIN_*` from `.env.prod`, and recreate the `backend` container so no bootstrap admin password remains in env vars.
