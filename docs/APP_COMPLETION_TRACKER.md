# Full-Stack Application Completion Tracker

**Completion Rule:** The application is **NOT complete** until every checkbox below is `[x]` AND `docs/ISSUE_LOG.md` has `0` open P0/P1 issues.

## Sprint 1: Foundation, Audited Schema & Catalog
- [x] `infra/docker-compose.yml` running PostgreSQL 16 (`btree_gist`), Redis 7, RabbitMQ *(Verified: all 3 containers healthy; Redis mapped to host `6380` in `.env` due to pre-existing `6379` container)*
- [x] Flyway `V1__init_schema.sql` matching all 16 audited tables in `docs/06_DATABASE_ERD.sql` *(Verified: `FlywaySchemaAndGistIT` + Hibernate 7.4 `ddl-auto=validate` on PostgreSQL 16.16)*
- [x] Spring Security JWT + Mobile OTP Auth (Redis TTL + 3 req/10 min rate limit) *(Verified: `AuthServiceTest` + `AuthOtpRateLimitIT` sequential & 10-thread concurrent burst)*
- [x] Admin CRUD APIs: Properties, Parent/Child Units, Meal Plans, Coupons, Tax Rules, Public R2 Media *(Verified: `AdminCatalogValidationTest` + `AdminCatalogSecurityAndCrudIT`)*
- [x] Angular 21/22 unified hybrid SSR/CSR application on port `4200` (`/` SSR storefront + lazy-loaded `/owner/*`, `/ops/*` PWA, `/admin/*` + `libs/shared-models`) *(Verified: `npm run lint`, `npm run build` `Initial total: 495.17 kB` zero budget warnings with lazy portal chunks, 40/40 Vitest specs, 14/14 Playwright mocked specs + 2/2 multi-context live specs)*
- [x] Sprint 1 Testcontainers + Unit Tests + Adversarial QA Audit passed (`0` P0/P1 open) *(Verified: `mvnw clean verify` 8/8 unit + 5/5 ITs, `ISSUE_LOG.md` 0 open P0/P1, 3 `VERIFIED_FIXED`)*

## Sprint 2: Search, Pricing Engine & SSR Storefront
- [x] Leaf-Unit availability search API (city, dates, guests, pool, pet-friendly) *(Verified: `LeafUnitAvailabilityRepository` + `PropertySearchService` + `SearchAndPricingIT`)*
- [x] Rule-based Pricing Engine (weekday/weekend/`pricing_overrides`/extra guests/`meal_plans`/`coupons`/`tax_rules`) *(Verified: `PricingServiceTest` + `AdminPricingOverrideController` + `BookingQuoteController` + `SearchAndPricingIT`)*
- [x] Guest Storefront SSR: `/` Home, `/stays/{city}` SEO page, `/villa/{slug}` PDP + `LodgingBusiness` JSON-LD *(Verified: `npm run build` SSR + Playwright `desktop-chromium` & `mobile-chromium`)*
- [x] Pre-filled WhatsApp Concierge CTA across PDP and Empty Search states *(Verified: `www` Vitest specs + Playwright E2E)*
- [x] Sprint 2 Unit + Integration + Playwright Desktop/Mobile E2E + QA Audit passed *(Verified: `mvnw clean verify` 11/11 unit + 6/6 ITs; frontend lint/build/8/8 Vitest + 4/4 Playwright green; `ISSUE_LOG.md` 0 open P0/P1)*

## Sprint 3: Checkout, Razorpay, Outbox & GST Ledger
- [x] Leaf-Unit Redis checkout lock (`unit_id ASC`, source-aware TTL: 10m DIRECT / 60–360m WHATSAPP) *(Verified: `RedisLeafUnitLockService` + `BookingConcurrencyAndOutboxIT` concurrent race, `ENTIRE_VILLA` vs `ROOM` deadlock resistance, same-day turnover & 180m WhatsApp TTL)*
- [x] `POST /api/v1/bookings/hold` + `Idempotency-Key` + Razorpay Order creation + expiry sweeper *(Verified: `BookingController` + `BookingHoldService` + `HoldExpirySweeper` + `BookingConcurrencyAndOutboxIT`)*
- [x] `POST /api/v1/webhooks/razorpay` HMAC verification + idempotent confirmation + `outbox_events` *(Verified: `RazorpayWebhookController` + `BookingConfirmationService` + `WebhookEcoLedgerAndKycIT` signature tampering, 3x replay, duplicate payment & stale-hold conflict)*
- [x] GST ECO Engine (Section 9(5) vs Section 52 `0.5% TCS` + 18% B2B commission) via `tax_rules` *(Verified: `EcoFinanceCalculatorTest` 2/2 + `WebhookEcoLedgerAndKycIT` Section 9(5) & Section 52 ledger checks)*
- [x] Append-only `payout_ledger` + sequential FY `invoices` PDF generator + `booking_refunds` *(Verified: `FinanceLedgerService`, `InvoicePdfGenerator` PDFBox, `BookingCancellationTest` & `WebhookEcoLedgerAndKycIT` `%PDF-` + `REFUND_ADJUSTMENT` + `CREDIT_NOTE`)*
- [x] Frontend Checkout page (double-click guard + countdown), `/bookings/{code}` polling & Private R2 KYC upload *(Verified: `www` Vitest 5/5 + Playwright E2E desktop/mobile 6/6 + `GuestKycController`/`GuestKycService` IT)*
- [x] Sprint 3 Concurrency, Webhook Replay, GST Math & QA Audit passed *(Verified: `mvnw clean verify` 15/15 unit + 9/9 ITs; frontend lint/build/10/10 Vitest + 6/6 Playwright green; `ISSUE_LOG.md` 0 open P0/P1/P2)*

## Sprint 4: Portals, Ops Automation & Final Release Gate
- [x] Homeowner Portal (`owner`): Live occupancy dashboard, personal date blocking, monthly payout statements *(Verified: `OwnerPortalController`/`OwnerPortalService`/`OwnerPayoutController`, `owner` Vitest 2/2, Playwright desktop/mobile E2E, `Sprint4PortalsRbacAndOutboxIT` owner IDOR & Leaf-Unit block tests)*
- [x] Caretaker PWA (`/ops`): OTP login, offline-cached `/ops/today` arrivals/meal counts, 5-min signed KYC view, checkout checklist *(Verified: `OpsController`/`OpsService`, `OpsOfflineQueueService`, `ops` Vitest, Playwright offline/check-in/checkout E2E, `Sprint4PortalsRbacAndOutboxIT` caretaker IDOR & 300s signed URL)*
- [x] Super Admin Console (`admin`): Unified calendar, manual `WHATSAPP` booking + Razorpay Payment Link, GSTR-8 export *(Verified: `AdminBookingController`/`AdminManualBookingService`, `AdminFinanceController`/`AdminFinanceService`, `admin` Vitest 3/3, Playwright E2E, Section 52 TCS JSON/CSV export)*
- [x] Transactional Outbox worker → RabbitMQ → WhatsApp Cloud API & Email notification templates *(Verified: `OutboxPollerService` `SKIP LOCKED`, `RabbitMqTopologyConfig`, `NotificationConsumer`, `NotificationDeliveryService`, `NotificationTemplateAndGstr8Test` 2/2 & `Sprint4PortalsRbacAndOutboxIT` real `RabbitMQContainer` end-to-end)*
- [x] **FINAL RELEASE GATE:** `mvn clean verify` green, `ng build` SSR + unit tests + Playwright E2E green, RBAC/IDOR audit passed, `0` open P0/P1 issues in `docs/ISSUE_LOG.md` *(Verified: `mvnw clean verify` unit + 10/10 Testcontainers ITs + JaCoCo >=95%; single-port `:4200` `npm run lint`, `ng build` `495.17 kB`, 40/40 Vitest + 14/14 Playwright mocked + 2/2 live multi-context E2E; `ISSUE_LOG.md` 0 open P0/P1/P2, 57 `VERIFIED_FIXED`)*
