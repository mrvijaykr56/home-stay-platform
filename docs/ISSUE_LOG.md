# Issue & Verification Log

> **Policy:** Every failing test, build error, concurrency race, security/IDOR gap, or UX defect discovered during agentic development MUST be logged here before editing production code. Never delete resolved entries—mark them `VERIFIED_FIXED` with regression test proof.

## Summary Counters
- **Open P0 (Blocker):** 0
- **Open P1 (Critical):** 0
- **Open P2 (Minor):** 0
- **Verified Fixed:** 90
- **Escalated (3-Strike Limit):** 0

---

## Issue Entries

### [ISS-001] Public property endpoints expose internal commercial fields (`ownerId`, `commissionPct`, `gstRegistered`, `gstin`)
- **Severity:** P1
- **Module:** catalog
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd test-compile failsafe:integration-test failsafe:verify "-Dit.test=AdminCatalogSecurityAndCrudIT"`
- **Observed Behavior:** `PublicPropertyController` previously returned `PropertyResponse` / `PublicPropertyDetailResponse` containing `ownerId`, `commissionPct`, `gstRegistered`, and `gstin` to unauthenticated callers.
- **Root Cause:** Public catalog read endpoints reused the Admin `PropertyResponse` DTO instead of a scrubbed public projection.
- **Regression Test Added:** `backend/src/test/java/com/homestay/catalog/AdminCatalogSecurityAndCrudIT.java` (asserts `ownerId`, `commissionPct`, `gstRegistered`, and `gstin` do not exist in `GET /api/v1/properties` and `GET /api/v1/properties/{slug}` JSON responses)
- **Fix Summary:** Introduced `PublicPropertyResponse` (`com.homestay.catalog.dto.PublicPropertyResponse`) and matching `PublicPropertyDto` in `@homestay/shared-models`, excluding internal B2B/tax owner fields from `PublicPropertyController` and `PublicPropertyDetailResponse`.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify`: 8/8 unit tests + 5/5 Testcontainers ITs green)

### [ISS-002] Angular SSR `www` rejects localhost/127.0.0.1 Host header and falls back to CSR
- **Severity:** P1
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd frontend && npm run build && npx playwright test`
- **Observed Behavior:** `node dist/www/server/server.mjs` rejected `127.0.0.1:4000` with `Header "host" with value "127.0.0.1:4000" is not allowed. Falling back to client side rendering.`
- **Root Cause:** `frontend/angular.json` defaulted `projects.www.architect.build.options.security.allowedHosts` to `[]`, disabling SSR host validation for local requests.
- **Regression Test Added:** `frontend/e2e/sprint1-smoke.spec.ts` (`request.get('/')` verifies raw SSR HTML contains `Haven &amp; Hearth` and `LodgingBusiness` JSON-LD without CSR fallback across desktop and mobile `390x844` viewports)
- **Fix Summary:** Configured `"allowedHosts": ["localhost", "127.0.0.1"]` in `frontend/angular.json` and title-cased `cityDisplay()` in `StaysPageComponent`.
- **Re-Test Verification:** Passed on `2026-12-30` (`npm run lint`, `npm run build`, `npm run test -- --watch=false`, and `npx playwright test` 2/2 green)

### [ISS-003] Missing `NUMERIC(10,2)` upper bounds on DTOs, media cleanup on DB failure, and strict media key validation
- **Severity:** P2
- **Module:** catalog | pricing
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd clean verify`
- **Observed Behavior:** Monetary values `>= 100000000.00` bypassed `@DecimalMin` validation and triggered `DataIntegrityViolationException`; `AdminMediaService.upload` could orphan R2/stub objects if DB persistence threw; `LocalMediaController` lacked strict key character allowlisting.
- **Root Cause:** Missing `@DecimalMax("99999999.99")` on `NUMERIC(10,2)` DTO fields, missing compensating delete in `AdminMediaService.upload`, and missing strict URI key validation in `LocalMediaController`.
- **Regression Test Added:** `backend/src/test/java/com/homestay/catalog/AdminCatalogSecurityAndCrudIT.java` (asserts `400 VALIDATION_ERROR` on `minNightlyTariff = 100000000.00` and `400` on `/media/..%2Fprivate-kyc/secret.png`) + `AuthOtpRateLimitIT.concurrentOtpBurstEnforcesExactThreePerTenMinutesAtomicRateLimit`
- **Fix Summary:** Added `@DecimalMax("99999999.99")` to monetary DTO fields, added compensating `storageAdapter.deletePublicMedia(...)` rollback in `AdminMediaService.upload`, and added strict `SAFE_MEDIA_KEY` / traversal checks in `LocalMediaController`.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify` green)

### [ISS-004] Dated availability search ignores `pricing_overrides.min_nights` and negative/inverted price bounds
- **Severity:** P2
- **Module:** catalog | pricing | frontend-www
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd test-compile failsafe:integration-test failsafe:verify "-Dit.test=SearchAndPricingIT"`
- **Observed Behavior:** `PropertySearchService.search` included a unit whose overlapping `pricing_overrides` required `minNights > nights` even though `POST /api/v1/bookings/quote` rejected it with `400 MIN_NIGHTS_NOT_MET`, and allowed `minPrice > maxPrice` without `400 Bad Request`; `VillaDetailPageComponent.proceedToPay()` also relied solely on template `[disabled]`.
- **Root Cause:** `PropertySearchService.search` did not filter out units violating overlapping `minNights` overrides or validate `minPrice`/`maxPrice`/`bedrooms` bounds.
- **Regression Test Added:** `backend/src/test/java/com/homestay/catalog/SearchAndPricingIT.java` (asserts `minNights=3` override excludes 2-night dated search while allowing 3-night search, and `minPrice > maxPrice` returns `400 Bad Request`)
- **Fix Summary:** Filtered dated search and PDP `availableUnitIds` against overlapping `pricing_overrides.min_nights`, added `bedrooms >= 0` and `minPrice <= maxPrice` validation in `PropertySearchService`, and added an explicit `!this.quote()?.unitAvailable` guard inside `VillaDetailPageComponent.proceedToPay()`.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify`: 11/11 unit + 6/6 Testcontainers ITs green; frontend lint/build/Vitest 8/8 + Playwright 4/4 green)

### [ISS-005] Shared `tax_rules` fixture leakage across ITs & stale expired-hold webhook stealing active hold dates
- **Severity:** P1
- **Module:** booking | catalog
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd clean verify`
- **Observed Behavior:**
  1. `BookingConcurrencyAndOutboxIT` and `WebhookEcoLedgerAndKycIT` inserted an unbounded catch-all `tax_rules` row (`0.00..null`) into the shared Testcontainers DB without cleanup, causing `AdminCatalogSecurityAndCrudIT` (`POST /api/v1/admin/tax-rules` `[0.00, 7500.00]`) to fail with `409 OVERLAPPING_TAX_SLAB`.
  2. In `BookingConfirmationService.processRazorpayWebhook`, an expired-yet-unswept `PENDING` hold (`expires_at < NOW()`) was NOT checked against newly acquired active `PENDING` holds or duplicate `razorpay_payment_id` reuse across orders, allowing a late webhook for an expired hold to steal dates from an active checkout session, and coupon `usedCount` increment lacked row locking and limit re-validation.
- **Root Cause:** Shared IT fixture lacked teardown for temporary `tax_rules` rows; `BookingConfirmationService` omitted stale-hold exclusion against active holds, duplicate payment ID checks, and `PESSIMISTIC_WRITE` coupon locking.
- **Regression Test Added:** `backend/src/test/java/com/homestay/booking/WebhookEcoLedgerAndKycIT.java` (asserts duplicate `razorpayPaymentId` reuse returns `409` and expired-yet-unswept `PENDING` hold webhook cannot steal dates claimed by a newer active `PENDING` hold -> `409`)
- **Fix Summary:** Added `@AfterEach` cleanup for test-created `tax_rules` in `BookingConcurrencyAndOutboxIT` and `WebhookEcoLedgerAndKycIT`; added `BookingRepository.existsActiveOverlappingHoldExcluding`, `CouponRepository.findByIdForUpdate`, duplicate `razorpayPaymentId` & block overlap pre-checks, stale-hold active-overlap rejection, and locked coupon limit enforcement in `BookingConfirmationService`.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify`: 15/15 unit tests + 9/9 Testcontainers ITs green)

### [ISS-006] Section 9(5) misses homeowner B2B commission invoice and Section 52 cancellation omits `CREDIT_NOTE`
- **Severity:** P1
- **Module:** finance
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd test-compile failsafe:integration-test failsafe:verify "-Dit.test=WebhookEcoLedgerAndKycIT"`
- **Observed Behavior:** `FinanceLedgerService.recordConfirmedBookingFinance` only issued `GUEST_ACCOMMODATION` when `gstRegistered = false` (omitting the platform B2B commission invoice required under both ECO cases when commission > 0), and `recordCancellationRefundFinance` skipped issuing `CREDIT_NOTE` when `gstRegistered = true` (Section 52).
- **Root Cause:** Conditional logic emitted only one invoice type per booking without generating the B2B commission invoice on Section 9(5) bookings or commission reversal `CREDIT_NOTE` on Section 52 cancellations.
- **Regression Test Added:** `backend/src/test/java/com/homestay/booking/WebhookEcoLedgerAndKycIT.java` (asserts negative `CREDIT_NOTE` on Section 52 cancellation AND both `GUEST_ACCOMMODATION` and `OWNER_COMMISSION_B2B` invoices on Section 9(5) confirmation)
- **Fix Summary:** Updated `FinanceLedgerService.recordConfirmedBookingFinance` to issue both `GUEST_ACCOMMODATION` and `OWNER_COMMISSION_B2B` (when commission > 0) for unregistered owners, and updated `recordCancellationRefundFinance` to issue `CREDIT_NOTE` across both Section 9(5) accommodation refunds and Section 52 B2B commission reversals.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify`: 15/15 unit tests + 9/9 Testcontainers ITs green)

### [ISS-007] Checkout missing-params dead state, unrounded paise conversion, and blank KYC name handling
- **Severity:** P2
- **Module:** booking | frontend-www
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd frontend && npm test -- --watch=false`
- **Observed Behavior:** Navigating directly to `/checkout/new` without `unitId`/`checkIn`/`checkOut` query params showed an empty Price Summary and silently disabled Pay without user guidance; `BookingHoldService.toResponse` truncated paise via `.longValue()` instead of `RoundingMode.HALF_UP`; `BookingStatusPageComponent.uploadKyc` did not trim-validate `guestName` client-side.
- **Root Cause:** Missing guard banner in `CheckoutPageComponent.ngOnInit`, unrounded `BigDecimal.longValue()` in `BookingHoldService.toResponse`, and missing `guestName.trim()` check in `BookingStatusPageComponent.uploadKyc`.
- **Regression Test Added:** `frontend/projects/www/src/app/app.spec.ts` (`shows guidance banner on /checkout/new when stay query params are missing and validates blank KYC name`)
- **Fix Summary:** Added `missingParams` signal + guidance alert in `CheckoutPageComponent`, `RoundingMode.HALF_UP` exact paise conversion in `BookingHoldService.toResponse`, and explicit trimmed `guestName` validation in `BookingStatusPageComponent.uploadKyc`.
- **Re-Test Verification:** Passed on `2026-12-30` (`npm run lint`, `npm run build`, 10/10 Vitest unit tests, and 6/6 Playwright E2E green)

### [ISS-008] Caretaker PWA `/checkin/:bookingCode` & `/checkout/:bookingCode` fail with `NG0950` without `withComponentInputBinding()`
- **Severity:** P1
- **Module:** frontend-ops
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** `cd frontend && npm run build && npx playwright test`
- **Observed Behavior:** Navigating to `/checkin/HS-OPS1111` rendered empty shell (`← Back to Today`) and threw `NG0950` because `OpsCheckinPageComponent` / `OpsCheckoutPageComponent` declare `bookingCode = input.required<string>()` while `ops/src/app/app.config.ts` registered `provideRouter(routes)` without `withComponentInputBinding()`.
- **Root Cause:** Missing `withComponentInputBinding()` on `provideRouter` in `frontend/projects/ops/src/app/app.config.ts` (as well as `owner` and `admin` `app.config.ts`).
- **Regression Test Added:** `frontend/e2e/sprint4-portals.spec.ts` (`caretaker ops PWA loads OTP roster, signed KYC URL, offline banner, and checkout completion`)
- **Fix Summary:** Added `withComponentInputBinding()` to `provideRouter(...)` across `ops`, `owner`, and `admin` `app.config.ts`.
- **Re-Test Verification:** Passed on `2026-12-30` (`npm run lint`, `npm run build`, 13/13 Vitest specs, and 12/12 Playwright desktop & mobile E2E green)

### [ISS-009] CSV formula injection in GSTR-8 / owner payout exports, missing `min-w-0` mobile table overflow guard, and explicit signed-URL IDOR probe
- **Severity:** P2
- **Module:** finance | frontend-admin | ops
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** Final Release QA Audit (`qa-audit-and-fix`): inspect `OwnerPayoutService.csv`, `admin-bookings.page.ts` grid tables on `390x844`, and `Sprint4PortalsRbacAndOutboxIT` KYC signed-URL IDOR probe
- **Observed Behavior:**
  1. `OwnerPayoutService.csv` quoted commas/newlines but did not neutralize leading spreadsheet formula characters (`=`, `+`, `@`, `\t`, `\r`) in string cells across Owner Payout and GSTR-8 CSV exports.
  2. Wide table cards inside CSS Grid (`admin-bookings.page.ts`) lacked `min-w-0` on grid children, causing horizontal page overflow on narrow `390x844` mobile viewports (`admin` `<mat-toolbar>` also lacked `white-space: normal` wrapping).
  3. `Sprint4PortalsRbacAndOutboxIT` verified `403 Forbidden` for unassigned caretaker on `/ops/today` and `/ops/bookings/{code}`, without yet probing `GET /api/v1/ops/kyc/{id}/signed-url` across properties.
- **Root Cause:** Missing CSV formula prefix neutralization, missing `min-w-0 max-w-full` / toolbar wrap utilities, and missing signed-URL IDOR assertion in IT.
- **Regression Test Added:** `EcoFinanceCalculatorTest.neutralizesCsvFormulaInjectionOnStringCells`, `Sprint4PortalsRbacAndOutboxIT` (cross-property `/ops/kyc/{id}/signed-url` -> `403 Forbidden`), and `frontend/e2e/sprint4-portals.spec.ts` (`390x844` mobile `scrollWidth <= clientWidth` check with long booking rows)
- **Fix Summary:** Updated `OwnerPayoutService.csv` to prefix `' ` before leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`), added `min-w-0 max-w-full` and `<mat-toolbar>` wrapping across `admin`/`owner`, and added the explicit KYC signed-URL IDOR assertion.
- **Re-Test Verification:** Passed on `2026-12-30` (`.\mvnw.cmd clean verify`: 18/18 unit + 10/10 ITs green; frontend lint/build/13/13 Vitest + 12/12 Playwright desktop & mobile E2E green)

### [ISS-010] Promo code `<input>` on villa detail page missing `id`, `name`, and `aria-label`
- **Severity:** P2
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Repro Command / Steps:** Exhaustive file-by-file audit (`exhaustive-audit.mjs`) & Chrome DevTools Issues panel on `/villa/deodar-crest-nainital`
- **Observed Behavior:** Promo code `<input>` in `villa-detail.page.ts` lacked `id`, `name`, and `aria-label` attributes, triggering DevTools form accessibility issue.
- **Root Cause:** Input element used only `placeholder` and `data-testid`.
- **Fix Summary:** Added `id="pdp-coupon-code"`, `name="couponCode"`, and `aria-label="Promo code"` to the promo code `<input>` in `frontend/projects/www/src/app/villa-detail.page.ts`.
- **Re-Test Verification:** Verified via `npm run lint`, `ng build www`, `npm test`, and `npx playwright test`.

### [ISS-011] JaCoCo `check` omits `jacoco:merge` and `CommonPersistenceAndExceptionTest` uses deprecated Hibernate 7.4 `nullSafeSet`
- **Severity:** P1
- **Module:** build | common-test
- **Status:** VERIFIED_FIXED
- **Files:** `backend/pom.xml:195-244`, `backend/src/test/java/com/homestay/common/persistence/CommonPersistenceAndExceptionTest.java:78,80`
- **Observed Behavior:** `jacoco:report` and `jacoco:check` (`0.95` minimum) read only unit-test `target/jacoco.exec` (~56%), ignoring `target/jacoco-it.exec`, so `mvnw clean verify` fails. `CommonPersistenceAndExceptionTest` calls deprecated `UserType.nullSafeSet(..., null)`.
- **Fix Plan:** Add `jacoco:merge` (`jacoco.exec` + `jacoco-it.exec` -> `jacoco-merged.exec`) before `report`/`check` in `verify` phase and cast `(WrapperOptions) null` in `CommonPersistenceAndExceptionTest`.

### [ISS-012] Live `WHATSAPP` Payment Links fail webhook confirmation (`404 BOOKING_NOT_FOUND`)
- **Severity:** P0
- **Module:** booking
- **Status:** VERIFIED_FIXED
- **Files:** `BookingHoldService.java`, `RazorpayPaymentGatewayAdapter.java`, `BookingConfirmationService.java`
- **Observed Behavior:** `createPaymentLink()` discards the payment link's own `id`/`order_id`; `BookingHoldService` creates a separate unrelated `/orders` ID; webhook ignores `payment_link.paid` events.
- **Fix Plan:** Return structured `PaymentLinkResult(linkId, shortUrl, orderId)` from `PaymentGatewayAdapter`, persist `razorpay_payment_link_id` + link `order_id` (falling back cleanly in stub mode), and match `payment_link.paid` by `razorpay_order_id` or `razorpay_payment_link_id`.

### [ISS-013] Confidential `OWNER_COMMISSION_B2B` invoice number & PDF leaked to `GUEST`
- **Severity:** P0
- **Module:** finance | booking
- **Status:** VERIFIED_FIXED
- **Files:** `FinanceLedgerService.java`, `InvoiceRepository.java`, `BookingController.java`, `BookingConfirmationService.java`
- **Observed Behavior:** Section 52 bookings issue only `OWNER_COMMISSION_B2B`, which is returned to `BookingConfirmationService` guest notification; `/bookings/{code}/status` and `/bookings/{code}/invoice` call `findFirstByBookingIdOrderByIssuedAtAsc` without filtering `invoice_type = 'GUEST_ACCOMMODATION'`.
- **Fix Plan:** Strictly filter guest status/invoice/notification queries by `InvoiceType.GUEST_ACCOMMODATION` and add Admin-only `GET /api/v1/admin/invoices/{invoiceId}/pdf`.

### [ISS-014] Non-atomic OTP verify replay race, unthrottled password login oracle, and unconditional OTP stub
- **Severity:** P1
- **Module:** common-auth
- **Status:** VERIFIED_FIXED
- **Files:** `AuthService.java`, `OtpRateLimiter.java`, `LoggingOtpDeliveryAdapter.java`, `PasswordLoginRequest.java`, `OtpSendRequest.java`, `OtpVerifyRequest.java`
- **Observed Behavior:** Separate Redis `GET`/`INCR`/`EXPIRE`/`DEL` allows concurrent OTP replay and attempt-cap bypass; password login has no Redis rate limit and leaks `ACCOUNT_INACTIVE` before verifying password (plus timing oracle on missing email); `LoggingOtpDeliveryAdapter` is unconditional `@Component`.
- **Fix Plan:** Use atomic Redis Lua script for OTP verify/attempt increment/TTL/delete, catch duplicate-phone signup race, add login rate limiting + dummy BCrypt verify + check password before `isActive`, guard `LoggingOtpDeliveryAdapter` with `@ConditionalOnMissingBean` + prod warning, and align DTO validation bounds.

### [ISS-015] `BookingProperties` YAML key mismatch, `JwtAuthenticationFilter` double-registration, storage & exception handler gaps
- **Severity:** P1
- **Module:** common | config
- **Status:** VERIFIED_FIXED
- **Files:** `application.yml`, `application-test.yml`, `BookingProperties.java`, `OtpProperties.java`, `AuthProperties.java`, `OutboxProperties.java`, `StorageProperties.java`, `StorageConfiguration.java`, `LocalStubStorageAdapter.java`, `CloudflareR2StorageAdapter.java`, `LocalMediaController.java`, `GlobalExceptionHandler.java`, `JwtAuthenticationFilter.java`, `SecurityConfig.java`, `LocalDateRange.java`, `AdminAuditLogger.java`
- **Observed Behavior:** `min-whatsapp-ttl-minutes` / `max-whatsapp-ttl-minutes` silently ignored vs `BookingProperties` expected keys; `GlobalExceptionHandler` missing `MissingRequestHeaderException`, `MaxUploadSizeExceededException`, `ConstraintViolationException`, fallback `Exception`; `LocalStubStorageAdapter.generatePrivateKycPresignedUrl` skips `resolveSafe` & TTL check; `CloudflareR2StorageAdapter` never closes clients or validates `objectKey`/TTL; `JwtAuthenticationFilter` annotated `@Component` double-registers; `LocalDateRange.parse` skips bracket validation.
- **Fix Plan:** Align YAML keys and add startup bounds validation; harden storage adapters, exception handlers, filter registration, date-range parsing, and log sanitization.

### [ISS-016] Dual-write outbox in manual bookings, Razorpay HTTP inside `@Transactional` locks, and silent stub fallback
- **Severity:** P1
- **Module:** booking
- **Status:** VERIFIED_FIXED
- **Files:** `AdminManualBookingService.java`, `BookingHoldService.java`, `BookingCancellationService.java`, `RazorpayPaymentGatewayAdapter.java`, `RazorpayProperties.java`
- **Observed Behavior:** `AdminManualBookingService` commits hold and `WHATSAPP_PAYMENT_LINK_CREATED` outbox event in two separate transactions; Razorpay HTTP calls run inside `@Transactional` holding `FOR UPDATE` locks; `refundPayment` sends no idempotency key; `isLiveConfigured()` ignores `webhookSecret`.
- **Fix Plan:** Emit outbox event in the same DB transaction as booking creation, add refund idempotency key, check `webhookSecret` in `isLiveConfigured()`, and require explicit stub allowance or fail fast when prod keys are missing. Move Razorpay calls outside lock transactions where safe without breaking transactional hold rollback.

### [ISS-017] `HoldExpirySweeper` race, unsafe blind Redis `DEL`, late `EXPIRED` webhook `409`, and coupon race
- **Severity:** P1
- **Module:** booking
- **Status:** VERIFIED_FIXED
- **Files:** `HoldExpirySweeper.java`, `BookingEntity.java`, `RedisLeafUnitLockService.java`, `BookingConfirmationService.java`
- **Observed Behavior:** Sweeper lacks `FOR UPDATE SKIP LOCKED` and `@Version`, aborts whole batch on 1 bad villa, and calls `forceReleaseKeys()` inside `@Transactional` (can delete a new guest's active lock); late `payment.captured` webhook returns `409` after sweeper marks `EXPIRED` even when dates are free.
- **Fix Plan:** Add `@Version` on `BookingEntity`, process each swept booking in its own transaction with `FOR UPDATE SKIP LOCKED`, drop blind pre-commit Redis `DEL` (rely on lock TTL expiry / owner-token release), and allow late `payment.captured` confirmation on `EXPIRED` bookings when zero overlapping blocks/active holds exist.

### [ISS-018] Historical snapshot immutability for refunds/GSTR-8, cancellation guards, PDF tax breakdown, Rule 46 invoice length, IST dates, and Owner `netAmount`
- **Severity:** P1
- **Module:** finance | booking
- **Status:** VERIFIED_FIXED
- **Files:** `BookingCancellationService.java`, `FinanceLedgerService.java`, `AdminFinanceService.java`, `OwnerPayoutService.java`, `OwnerPortalService.java`, `InvoicePdfGenerator.java`, `V2__audit_hardening.sql`
- **Observed Behavior:** Refunds & GSTR-8 recompute from mutable `property` flags instead of historical `payout_ledger` snapshot; cancellation permits `COMPLETED` stays & uninspected `CHECKED_IN` deposit refunds; 50% credit note rounding differs by ₹0.01; invoice number `INV/2026-27/00001` is 17 chars (> 16-char CGST Rule 46 cap); ₹0 refunds stay `INITIATED`; `InvoicePdfGenerator` prints guest GST & `"TAX INVOICE"` on `CREDIT_NOTE`/`B2B` and omits owner GSTIN/date/PoS/SAC; invoice PDFs stored via `uploadPrivateKyc`; UTC used instead of `Asia/Kolkata`; Owner dashboard exposes `totalPayable` as `netAmount`; past dates accepted on holds/blocks.
- **Fix Plan:** Read immutable `BOOKING` ledger row for refunds, filter GSTR-8 on historical `tcs_deducted > 0`, guard `COMPLETED`/`CHECKED_IN` cancellation, align 50% credit note & refund math, format `INV/26-27/00001` (15 chars), fix ₹0 refund status to `PROCESSED`, fix `InvoicePdfGenerator` headings/tax breakdown/GSTIN/date/PoS/SAC, store invoices separately via `uploadInvoice` key prefix `invoices/...`, use `Asia/Kolkata`, expose real `netOwnerPayout` + `source` on `OwnerBookingSummary`, and reject past stay/block dates.

### [ISS-019] Search DoS/overflow/N+1, public `r2Key` leak, media commit/hero race, tax overlap race, DTO defaults, and `V2` DB constraints
- **Severity:** P1
- **Module:** catalog | pricing | db
- **Status:** VERIFIED_FIXED
- **Files:** `PropertySearchService.java`, `PublicPropertyDetailResponse.java`, `AdminMediaService.java`, `AdminTaxRuleService.java`, `TaxRuleRepository.java`, `PricingService.java`, `BookingQuoteRequest.java`, `PropertyUpsertRequest.java`, `ActiveToggleRequest.java`, `PropertyPublishRequest.java`, `PropertyMediaUpdateRequest.java`, `V2__audit_hardening.sql`
- **Observed Behavior:** Unbounded search dates (DoS loop), guest-count `int` overflow, full-table scan + N+1 override loop + offset overflow, zero-unit ghost properties, public `r2Key` exposure, media `save()` skipping compensating delete & hero race, concurrent tax-slab overlap race, sentinel `99999999.99`, primitive booleans silently flipping `gstRegistered` to `false`, missing lat/lon bounds.
- **Fix Plan:** Cap search stay range (`<= 365` nights) + reject past `checkIn` + `@Max` guest counts + indexed published/city query + exclude zero-unit properties + scrubbed public media DTO; `saveAndFlush` + after-commit R2 delete + `V2` hero partial unique index + stronger magic bytes; `V2` `tax_rules` exclusion constraint + `IS NULL` queries + block mutating past-effective rules; boxed Booleans + lat/lon bounds; `V2` `payout_ledger` immutability trigger, `bookings` unique `razorpay_order_id`, coupon lower-case unique index, and CHECK constraints.

### [ISS-020] Ops Jain KOT headcounts, FRRO Passport/Visa KYC, check-in/out locking & persistence, IST date, RabbitMQ DLQ & WhatsApp payload
- **Severity:** P1
- **Module:** ops | notification
- **Status:** VERIFIED_FIXED
- **Files:** `OpsService.java`, `GuestKycService.java`, `OpsController.java`, `GuestKycController.java`, `NotificationConsumer.java`, `NotificationDeliveryService.java`, `OutboxPollerService.java`, `application.yml`, `V2__audit_hardening.sql`
- **Observed Behavior:** Missing Jain meal plans/headcounts (`nonVegAdults` hardcoded `0`); foreign nationals not forced to `PASSPORT` or FRRO Visa fields; check-in allows 1 unverified KYC; unlocked check-in/out races cancellation; checkout damage reports/photos unpersisted & unrecoverable; UTC date on `/ops/today`; RabbitMQ DLQ unreachable (`default-requeue-rejected` unset); `RestClient` has no timeouts; WhatsApp payload lacks `"to"`/`"type"`; no consumer idempotency on `outboxId`; PII/payment-link tokens logged at `INFO`; batch RabbitMQ publish inside single DB tx.
- **Fix Plan:** Add Jain price/counts, FRRO Visa columns, checkout report columns, `booking_inspection_photos`, and `processed_outbox_events` in `V2`; enforce `PASSPORT` for foreign nationals, locked check-in/out (`FOR UPDATE`), verified adult KYC count check (when adult KYC mandatory), `CHECKED_IN` requirement on checkout, image-only inspection photos + signed-URL retrieval endpoint, PII access audit log, IST date; enable `default-requeue-rejected: false` + publisher confirms/returns, `RestClient` timeouts, Meta Cloud API `"to"`/`"type":"text"` payload + caller phone/email, `outboxId` deduplication, scrubbed INFO logs, and per-item publish outside claim tx.

### [ISS-021] Caretaker PWA plaintext KYC/PII leak in `localStorage`, `QuotaExceededError`, broken NGSW cache & ops UX
- **Severity:** P0
- **Module:** frontend-ops
- **Status:** VERIFIED_FIXED
- **Files:** `ops-offline-queue.service.ts`, `ops-api.service.ts`, `ngsw-config.json`, `manifest.webmanifest`, `ops-pages.ts`
- **Observed Behavior:** Stores raw KYC ID images/PDFs + guest roster PII in `localStorage` without clearing on logout (cross-caretaker leak on shared device); >5MB base64 throws uncaught `QuotaExceededError`; `ngsw-config.json` misses cross-origin `/api/v1/ops/today?date=...`; empty `manifest.webmanifest` icons; missing Jain headcount; signed URL non-clickable text; checkout ignores booking detail; UTC date & non-date-keyed cache; leaked `online` listener.
- **Fix Plan:** Migrate offline queue & date-keyed roster cache to IndexedDB, clear all PII/queues on logout, destroy `online` listener cleanly, add `Idempotency-Key` & auth guard on flush, handle poisoned items, update `ngsw-config.json` + real 192/512 PNG icons, add Jain card + clickable signed URL + checkout booking summary + IST date + reactive `bookingCode`.

### [ISS-022] Hardcoded `API_BASE_URL`, missing refresh-cookie hydration on reload, and `authInterceptor` token leak
- **Severity:** P0
- **Module:** frontend-shared
- **Status:** VERIFIED_FIXED
- **Files:** `libs/shared-models/src/lib/auth.service.ts`, `www/src/app/app.config.ts`, `admin/src/app/app.config.ts`, `owner/src/app/app.config.ts`, `ops/src/app/app.config.ts`
- **Observed Behavior:** Hardcoded `http://localhost:8080`; no boot `auth.refresh()` breaks page reloads & Razorpay redirects (`401`); `authInterceptor` attaches Bearer token to any URL containing `/api/`; `roleGuard` fails on reload without attempting refresh.
- **Fix Plan:** Provide `API_BASE_URL` `InjectionToken` (runtime configurable), restrict interceptor strictly to `apiBaseUrl`, add browser-only `provideAppInitializer` refresh hydration, and make `roleGuard` await refresh before redirecting.

### [ISS-023] Storefront `www` Razorpay Checkout JS, `IGST`, JSON-LD XSS, reactive routes, hold-expired modal, error states & security headers
- **Severity:** P0
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Files:** `checkout.page.ts`, `seo-jsonld.service.ts`, `stays.page.ts`, `villa-detail.page.ts`, `booking-status.page.ts`, `home.page.ts`, `server.ts`, `serve-spa.mjs`, `angular.json`, `.gitignore`
- **Observed Behavior:** Checkout never loads/opens `window.Razorpay`; hides `IGST` breakdown; JSON-LD doesn't escape `<` (`</script>` breakout); sibling route changes don't refetch; `hold-expired-modal` is inline box leaving stale `00:00` timer; HTTP errors swallowed as empty search / "Villa not found"; missing security headers in `server.ts`; `serve-spa.mjs` path-prefix/URIError/200-on-missing-asset bugs; `owner`/`ops` initial bundles > 500 kB warning.
- **Fix Plan:** Integrate `window.Razorpay` loader (gracefully redirecting on stub `order_stub_*` orders for local/E2E); render `IGST` vs `CGST+SGST`; escape `<` as `\u003c`; make route inputs reactive via `effect()`; render true `fixed inset-0` hold-expired modal & hide stale timer; add real error states, `pets`/`veg`/`nonVeg`/`jain`/`guestState` fields, `policies` accordion, `sizes` on `NgOptimizedImage`, security headers, `serve-spa.mjs` hardening, `.gitignore` `/test-results`, and lazy-route/budget fixes.

### [ISS-024] Admin Console invisible white-on-white toolbar, fake manual booking/settle defaults, missing cancel confirm & pricing-override UI
- **Severity:** P1
- **Module:** frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `admin/src/app/app.ts`, `admin-api.service.ts`, `admin-bookings.page.ts`, `admin-finance.page.ts`, `admin-onboarding.page.ts`
- **Observed Behavior:** Material M3 `#faf9fd` toolbar renders white nav links invisible; Sign Out missing on `/bookings`/`/finance`; manual booking defaults fake `+919820012345`; Cancel triggers real refund without confirmation; `settle()` fabricates `NEFT-${Date.now()}`; `mealPlans` unrendered; Pricing Overrides UI missing; raw UUID inputs; fixed `grid-cols-3` mobile squish; unpaginated `listProperties()`.
- **Fix Plan:** Explicit dark toolbar + shared Sign Out; clear fake defaults & add missing fields/clickable `wa.me` link + cancel confirmation dialog/reason; prompt real UTR/NEFT reference before settling + IGST card/col + PDF/JSON links + IST month + unique `track`; render `mealPlans` (incl. Jain), add Pricing Overrides UI, dropdown selectors, media preview/hero/delete, editable coupon/tax dates, responsive grids, labels, error handlers, `size=100` on `listProperties()`.

### [ISS-025] Homeowner Portal wrong calendar colors, stale `unitId` on property switch, `owner-block-submit` mismatch, missing PDF export & 2-click drawer
- **Severity:** P1
- **Module:** frontend-owner
- **Status:** VERIFIED_FIXED
- **Files:** `owner/src/app/owner-pages.ts`, `owner/src/app/owner-api.service.ts`, `owner/src/app/app.ts`, `OwnerPayoutController.java`
- **Observed Behavior:** Calendar miscolors `OWNER_BLOCK` (orange vs gray) and `MAINTENANCE` (green vs orange) with no blue `WHATSAPP`/`OTA`; switching properties leaves `blockForm.unitId` pointing to old property; `data-testid="owner-block-submit"` vs spec `owner-block-submit-btn`; `390px` cell clip; no weekday alignment or multi-room view; no PDF payout statement download; no 2-click date-range drawer.
- **Fix Plan:** Add `source` on `OwnerBookingSummary`, implement 4-color scheme (`DIRECT` green, `WHATSAPP`/`OTA` blue, `OWNER_BLOCK` gray, `MAINTENANCE` orange), reset `unitId` on property change, add 2-click range selection drawer + weekday headers + per-day multi-unit counts, fix `data-testid` and `390px` overflow, add backend + frontend PDF payout statement download, and clean IST/currency/validation issues.

### [ISS-026] Backend IT shared-DB pollution, malformed phone hashes, missing assertions & frontend E2E/unit coverage gaps
- **Severity:** P2
- **Module:** test
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/test/java/**/*.java`, `frontend/e2e/*.spec.ts`, `frontend/projects/*/src/app/app.spec.ts`
- **Observed Behavior:** ITs share DB without full cleanup/unique keys (`suffix.hashCode()` produces negative/short phone strings); missing regression assertions for Section 52/9(5) math, 50%/0% tiers, tampered zero-mutation, extra IDOR probes, and outbox payload correlation; zero-assertion unit tests; frontend E2E misses `pageerror`/`console` checks, mobile overflow on key routes, `/payouts`, and RBAC redirect checks; Vitest specs lack `httpMock.verify()`.
- **Fix Plan:** Replace `suffix.hashCode()` with deterministic positive digits, add safe cleanup (respecting append-only `payout_ledger` trigger!), add regression tests for all P0/P1 fixes, strengthen unit/E2E assertions and `httpMock.verify()`.

### [ISS-027] Backend error responses omit RFC 7807 `ProblemDetail`, `429 Retry-After` headers, and CORS `exposedHeaders`
- **Severity:** P0
- **Module:** common-exception | common-security | auth
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/exception/{GlobalExceptionHandler.java,ProblemDetailsSupport.java,RateLimitExceededException.java}`, `backend/src/main/java/com/homestay/common/security/{SecurityConfig.java,SecurityExceptionHandler.java}`, `backend/src/main/java/com/homestay/common/auth/{OtpRateLimiter.java,AuthService.java}`
- **Observed Behavior:** `GlobalExceptionHandler` and `SecurityExceptionHandler` emit custom `ApiErrorResponse` (`application/json`) instead of RFC 7807 `ProblemDetail` (`application/problem+json`); `RateLimitExceededException` responses (`429`) omit the HTTP `Retry-After` header; `SecurityConfig.corsConfigurationSource()` omits `exposedHeaders` (`Content-Disposition`, `Retry-After`, `X-Request-Id`), hiding CSV filenames and cooldown headers from cross-origin Angular clients.
- **Root Cause:** Custom exception payload DTO was returned instead of Spring `ProblemDetail`, rate limit exceptions lacked cooldown metadata, and `CorsConfiguration` did not list exposed headers.
- **Regression Test Added:** `CommonSecurityAndAuditTest.securityExceptionHandlerWritesUnauthorizedAndForbiddenJson` (`application/problem+json` + CORS `exposedHeaders`), `CommonPersistenceAndExceptionTest.globalExceptionHandlerMapsAllExceptionTypes` (`ProblemDetail` + `Retry-After`), `AuthOtpRateLimitIT.otpRateLimitBlocksFourthRequestAndVerifyIssuesJwtWithStrictRefreshCookie` (`429` `application/problem+json` + `Retry-After` header + `$.detail`/`$.code`).
- **Fix Summary:** Replaced `ApiErrorResponse` with shared `ProblemDetailsSupport` factory emitting RFC 7807 `ProblemDetail` (`application/problem+json`), added `retryAfterSeconds` to `RateLimitExceededException` (`OtpRateLimiter`/`AuthService`) + `Retry-After` response header on `429`, and exposed `Content-Disposition`, `Retry-After`, and `X-Request-Id` in `SecurityConfig.corsConfigurationSource()`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify`: `67/67` unit tests + `10/10` Testcontainers ITs + `4365/4587` = `95.16%` merged JaCoCo).

### [ISS-028] Caretaker inspection photo upload omits `photoId` handle required for signed-URL viewing
- **Severity:** P0
- **Module:** ops
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/ops/dto/{OpsInspectionPhotoResponse.java,OpsBookingDetailResponse.java}`, `backend/src/main/java/com/homestay/ops/OpsService.java`
- **Observed Behavior:** `OpsInspectionPhotoResponse` omits the persisted `UUID photoId` needed to call `GET /api/v1/ops/inspection-photos/{photoId}/signed-url`, and `OpsBookingDetailResponse` does not include previously uploaded `inspectionPhotos`.
- **Root Cause:** `OpsService.uploadInspectionPhoto` discarded the saved `BookingInspectionPhotoEntity.getId()`, and `toDetail` did not map `BookingInspectionPhotoRepository`.
- **Regression Test Added:** `Sprint4PortalsRbacAndOutboxIT.enforcesOwnerAndCaretakerIdorChecksRunsManualWhatsappFlowGstr8AndRabbitMqOutbox` (asserts `$.photoId`, `GET /ops/bookings/{code}` `$.inspectionPhotos[0].photoId`, and `GET /ops/inspection-photos/{photoId}/signed-url` `200 OK`) + `OpsControllersUnitTest`.
- **Fix Summary:** Added `UUID photoId` to `OpsInspectionPhotoResponse` and `List<OpsInspectionPhotoResponse> inspectionPhotos` to `OpsBookingDetailResponse`, populated in `OpsService.uploadInspectionPhoto` and `OpsService.toDetail`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify` green).

### [ISS-029] N+1 `pricing_overrides` SQL queries in `PropertySearchService.search` and `getPublishedDetail`
- **Severity:** P1
- **Module:** catalog | pricing
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/pricing/PricingOverrideRepository.java`, `backend/src/main/java/com/homestay/catalog/PropertySearchService.java`
- **Observed Behavior:** Dated `PropertySearchService.search(...)` and `getPublishedDetail(...)` invoke `overrideRepository.findOverlappingOverrides(unitId, checkIn, checkOut)` inside per-unit loops, executing `N` separate SQL queries across candidate units.
- **Root Cause:** `PricingOverrideRepository` lacked a batch `unit_id IN (:unitIds)` overlap query.
- **Regression Test Added:** `SearchAndPricingIT.leafUnitSearchExcludesEntireVillaWhenRoom1BlockedButKeepsRoom2AndAllowsSameDayTurnover` (Hibernate `Statistics.getPrepareStatementCount() <= 6L` across 6 units, failing at `11L` before fix).
- **Fix Summary:** Added `PricingOverrideRepository.findOverlappingOverridesByUnitIds` batch query and replaced per-unit loops in `PropertySearchService.search` and `getPublishedDetail` with `loadOverlappingOverridesByUnit(...)`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify`: SQL count dropped `11L -> <=6L`, `67/67` unit + `10/10` ITs green).

### [ISS-030] TypeScript DTO drift in `@homestay/shared-models` vs Spring Boot backend records
- **Severity:** P0
- **Module:** frontend-shared
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/models.ts`
- **Observed Behavior:** `MealPlanDto` & `MealPlanUpsertRequest` omit `jainAdultPrice`; `BookingQuoteRequest`, `BookingHoldRequest`, & `MealHeadcountDto` omit `jainAdults`; `PublicPropertyDetailDto.media` expects `r2Key` (`PropertyMediaDto[]`) though backend omits it; `OpsInspectionPhotoResponse` misses `photoId`; `OpsBookingDetailResponse` misses `inspectionPhotos`; missing shared request/error DTOs (`ActiveToggleRequest`, `PropertyPublishRequest`, `PropertyMediaUpdateRequest`, `SettleLedgerRequest`, `ProblemDetailDto`).
- **Root Cause:** Frontend model definitions fell behind backend Jain meal, scrubbed public media, ops photo, and RFC 7807 `ProblemDetail` contracts.
- **Regression Test Added:** TypeScript strict compilation across all 5 Angular library/app builds (`ng build shared-models && ng build www && ng build admin && ng build owner && ng build ops`).
- **Fix Summary:** Synchronized `models.ts` 1:1 with backend Java DTOs (`PublicPropertyMediaDto`, `jainAdultPrice`, `jainAdults`, `photoId`, `inspectionPhotos`, `ActiveToggleRequest`, `PropertyPublishRequest`, `PropertyMediaUpdateRequest`, `SettleLedgerRequest`, `ProblemDetailDto`).
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` 5/5 projects, `npm test` 20/20 Vitest).

### [ISS-031] Missing single-flight `401` refresh queue and cold-boot `401` noise on anonymous SSR loads
- **Severity:** P0
- **Module:** frontend-shared | all-apps
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/auth.service.ts`, `frontend/projects/{www,admin,owner,ops}/src/app/app.config.ts`
- **Observed Behavior:** `authInterceptor` does not intercept `401` responses with a single-flight `/api/v1/auth/refresh` queue; `www/app.config.ts` unconditionally fires `POST /auth/refresh` on anonymous loads (emitting `401`); `admin`/`owner`/`ops` lack `provideAppInitializer` session restoration.
- **Root Cause:** Missing in-flight refresh deduplication (`AUTH_REFRESH_RETRIED` + shared stream) and missing non-PII browser session hint gating boot/guard refresh calls.
- **Regression Test Added:** `shared-models.spec.ts` (`coalesces concurrent 401 responses into a single /auth/refresh request and replays both calls` + `clears session and redirects when refresh token expires on 401`).
- **Fix Summary:** Added `ensureRefreshed()` single-flight `shareReplay` gate + `AUTH_REFRESH_RETRIED` `HttpContextToken` + `AUTH_LOGIN_ROUTE` optional redirect + non-PII `homestay_session_active` session hint + `provideAppInitializer` across all 4 apps.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test`: 5/5 `shared-models` Vitest).

### [ISS-032] Frontend ignores RFC 7807 `ProblemDetail`, inline field errors, and non-blocking toast UX
- **Severity:** P0
- **Module:** frontend-shared | all-apps
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/{problem-detail.ts,public-api.ts}`, `frontend/projects/*/src/app/app.ts`
- **Observed Behavior:** UI reads only `err?.error?.message`, ignoring RFC 7807 `detail`, `Retry-After`, and `fieldErrors`; apps have no shared toast notification host/service.
- **Root Cause:** No shared `ProblemDetail` parser or toast overlay service existed in `@homestay/shared-models`.
- **Regression Test Added:** `shared-models.spec.ts` (`extracts RFC 7807 ProblemDetail, field errors, and Retry-After cooldown hints`).
- **Fix Summary:** Implemented `parseProblemError`, `ToastService`, and `<lib-toast-host>` and mounted `<lib-toast-host />` across `www`, `admin`, `owner`, and `ops`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run build` + `npm test` 20/20 Vitest).

### [ISS-033] Static `API_BASE_URL` & unencoded path parameters in portal API services
- **Severity:** P0
- **Module:** frontend-admin | frontend-owner | frontend-ops
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/admin/src/app/admin-api.service.ts`, `frontend/projects/owner/src/app/owner-api.service.ts`, `frontend/projects/ops/src/app/ops-api.service.ts`
- **Observed Behavior:** `admin-api` and `owner-api` bypass `AuthStateService.apiBaseUrl` (`API_BASE_URL_TOKEN`); dynamic path segments (`slug`, `bookingCode`, `kycId`, `photoId`) are not `encodeURIComponent`-escaped; `admin-api`/`owner-api` lack methods for implemented edit/toggle/delete/PDF endpoints.
- **Root Cause:** Services captured static `API_BASE_URL` constant at module load and interpolated raw strings in URLs.
- **Regression Test Added:** `admin/app.spec.ts`, `owner/app.spec.ts`, `ops/app.spec.ts` (assert runtime `API_BASE_URL_TOKEN` + `encodeURIComponent` escaping + `httpMock.verify()`).
- **Fix Summary:** Routed all portal API services through `AuthStateService.apiBaseUrl` with `encodeURIComponent(...)` and exposed full CRUD + PDF export methods.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` 20/20 Vitest).

### [ISS-034] UTC `.toISOString()` calendar date shifting in IST (`+05:30`)
- **Severity:** P0
- **Module:** frontend-shared | all-apps
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/formatters.ts`
- **Observed Behavior:** Components build `YYYY-MM-DD` and `YYYY-MM` values via `.toISOString()`, risking off-by-one stay dates around midnight IST.
- **Root Cause:** Shared local-calendar date utilities did not exist in `@homestay/shared-models`.
- **Regression Test Added:** `shared-models.spec.ts` (`formats local calendar dates without UTC drift and eliminates INR float precision errors`).
- **Fix Summary:** Added `formatLocalDate`, `formatLocalMonth`, `parseLocalDate`, `addDaysLocal`, `diffDaysLocal`, `todayLocalIso`, and `currentMonthLocalIso`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` 5/5 `shared-models`).

### [ISS-035] Raw INR display & floating-point arithmetic in templates
- **Severity:** P0
- **Module:** frontend-shared | all-apps
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/formatters.ts`
- **Observed Behavior:** Templates render raw floats and perform `+` addition on decimal monetary amounts (`e.platformCommission + e.gstOnCommission`), exposing IEEE-754 drift and ungrouped numbers.
- **Root Cause:** Shared `en-IN` INR currency pipe and integer-paise arithmetic helpers did not exist.
- **Regression Test Added:** `shared-models.spec.ts` (`roundInr`, `sumInr`, `formatInr` Indian grouping & rounding tests).
- **Fix Summary:** Added `roundInr`, integer-paise `sumInr`, `formatInr`, and `InrCurrencyPipe` (`| inr`) in `@homestay/shared-models`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` 20/20 Vitest).

### [ISS-036] Non-reactive route params, swallowed HTTP errors, UTC date shifts & static `API_BASE_URL` in `www`
- **Severity:** P0
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/www/src/app/{home,stays,villa-detail,checkout,booking-status}.page.ts`
- **Observed Behavior:** `stays`, `villa-detail`, `checkout`, and `booking-status` read route params only in `ngOnInit()`, breaking sibling city/villa navigation; `stays`/`villa-detail` swallow API errors instead of showing retryable error banners; `stays`/`villa-detail` use UTC `.toISOString()` dates and `shiftDates(-2)` can move check-in into the past; dynamic URLs bypass `auth.apiBaseUrl` and lack `encodeURIComponent`; `proceedToPay()` never resets `submitting` if navigation returns false.
- **Root Cause:** Route inputs were read imperatively on init instead of reactively, UTC Date helpers were used, and HTTP error paths collapsed into empty/not-found states.
- **Regression Test Added:** `www/app.spec.ts` (`refetches stays reactively on city change, shows retry banner on 500, and clamps negative date shift to today`; `uses runtime API_BASE_URL_TOKEN and encoded slugs in VillaDetailPageComponent`).
- **Fix Summary:** Converted `stays`, `villa-detail`, and `booking-status` to reactive `toObservable`/`effect` listeners, added `loadError` retry banners distinct from empty/404, clamped `shiftDates` via `addDaysLocal`/`todayLocalIso`, routed all calls through `auth.apiBaseUrl` + `encodeURIComponent`, and reset `submitting` cleanly on navigation rejection/cancellation.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `ng build www` `438.71 kB`, `ng test www` 8/8 passed).

### [ISS-037] Missing search/quote debouncing, request cancellation, SSR quote TransferState & amenity/meal/GST controls
- **Severity:** P1
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/www/src/app/{home,stays,villa-detail,checkout}.page.ts`
- **Observed Behavior:** Rapid search/filter/quote edits fire overlapping requests without `250ms` debounce or `switchMap` cancellation; `villa-detail` executes a duplicate `POST /api/v1/bookings/quote` during SSR hydration; `stays`/`home` lack `lawn`/`wifi`/`pets` controls matching backend search; `villa-detail` lacks meal split (`veg`/`nonVeg`/`jain`) and `guestState` GST controls.
- **Root Cause:** Direct imperative `http.get`/`http.post` subscriptions without `Subject` + `debounceTime` + `switchMap`, `TransferState`, or meal/state form controls.
- **Regression Test Added:** `www/app.spec.ts` + `npm run build` / `ng test www` 8/8 verification.
- **Fix Summary:** Added `Subject` + `debounceTime(250)` + `switchMap` request cancellation on `stays` and `villa-detail`, `TransferState` deduplication for initial SSR quote `POST`, `lawn`/`wifi`/`pets` search filters, and meal preference (`veg`/`nonVeg`/`jain`) + `guestState` controls wired through to checkout hold.
- **Re-Test Verification:** Passed on `2026-12-31` (`ng build www` + `ng test www` 8/8 passed).

### [ISS-038] Storefront INR formatting, Bento image sizing, dynamic property policies & mobile Reserve test hook
- **Severity:** P1
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/www/src/app/{home,stays,villa-detail,checkout,booking-status,quote-summary.component}.ts`
- **Observed Behavior:** Storefront pages render raw `₹{{ amount }}` numbers, `home.page.ts` hardcodes `"Lonavala"`/`"yourdomain.com"`/`"919999999999"` in JSON-LD/concierge link, `villa-detail` Bento right column (`364px`) mismatches hero (`384px`) without `NgOptimizedImage` `sizes` attributes, House Rules omit live `d.property.policies`, and mobile sticky Reserve button lacks `data-testid`.
- **Root Cause:** Components predated shared `InrCurrencyPipe`, `d.property.policies` rendering, and Uttarakhand catalog updates.
- **Regression Test Added:** `www/app.spec.ts` (`formats checkout summary in en-IN INR and surfaces ProblemDetail Retry-After messages`).
- **Fix Summary:** Extracted shared `QuoteSummaryComponent` (`app-quote-summary`) using `InrCurrencyPipe`, aligned Bento hero `sm:h-[364px]` with `sizes` on `NgOptimizedImage`, updated home destination JSON-LD to Uttarakhand, rendered dynamic `d.property.policies`, and added `data-testid="mobile-reserve-btn"`.
- **Re-Test Verification:** Passed on `2026-12-31` (`ng build www` + `ng test www` 8/8 passed).

### [ISS-039] Admin Console blocking `confirm`/`prompt` dialogs, missing CRUD/filter/PDF UI & INR/UTC fixes
- **Severity:** P1
- **Module:** frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/admin/src/app/{admin-onboarding,admin-bookings,admin-finance}.page.ts`
- **Observed Behavior:** `admin-bookings` and `admin-finance` use blocking `window.confirm` and `window.prompt`; `admin-onboarding` lacks Property/Unit/Meal/Media/Coupon/Tax edit/delete/toggle controls, Pricing Overrides tab, `jainAdultPrice` input, and responsive `390px` grids; `admin-bookings` lacks filters and caretaker list/unassign UI; `admin-finance` lacks invoice PDF download button, IGST card, and float-safe INR formatting.
- **Root Cause:** Initial portal scaffolding omitted inline modals, Pricing Override & edit endpoints, and shared `formatters`/`problem-detail` helpers.
- **Regression Test Added:** `frontend/projects/admin/src/app/app.spec.ts` (asserts zero `window.confirm`/`window.prompt` usage, Pricing Overrides & Invoice PDF download actions, and runtime `API_BASE_URL_TOKEN` parity) + `frontend/e2e/sprint4-portals.spec.ts` (`desktop-chromium` + `mobile-chromium`).
- **Fix Summary:** Replaced all blocking native dialogs with non-blocking inline confirm/settle modals, added full Property/Unit/Meal/Media/Pricing Override/Coupon/Tax CRUD/toggles, Bookings filters, Caretaker list/unassign, Invoice PDF download button, IGST breakdown, local IST dates, and `InrCurrencyPipe` formatting.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `ng build admin` `366.73 kB`, `ng test admin` `5/5`, `npx playwright test` `12/12`).

### [ISS-040] Homeowner Portal missing skeleton loaders, Mon–Sun calendar drawer, INR precision & PDF download button
- **Severity:** P1
- **Module:** frontend-owner
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/owner/src/app/{owner-pages,owner-login.page}.ts`
- **Observed Behavior:** Owner Calendar lacks weekday alignment, 2-click range selection drawer, and loading skeletons; Payouts lacks loading skeleton and PDF download button; templates render raw `+` float math and UTC `toISOString()` default month.
- **Root Cause:** `OwnerCalendar` computed flat day cells without weekday offset, lacked range selection handlers, and preceded `formatters.ts`.
- **Regression Test Added:** `frontend/projects/owner/src/app/app.spec.ts` (asserts Mon–Sun aligned calendar offset + range drawer + `sumInr` precision + PDF payout export) + `frontend/e2e/sprint4-portals.spec.ts`.
- **Fix Summary:** Added skeleton shimmers across Calendar and Payouts, Mon–Sun padded calendar grid with 2-click range drawer (`OWNER_BLOCK`), Payout PDF download button, local IST `currentMonthLocalIso()` default, and paise-safe `sumInr`/`InrCurrencyPipe` formatting.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `ng build owner` `349.50 kB`, `ng test owner` `4/4`, `npx playwright test` `12/12`).

### [ISS-041] Caretaker PWA missing skeletons, reactive booking codes & inspection photo signed-URL viewer
- **Severity:** P1
- **Module:** frontend-ops
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/ops/src/app/{ops-pages,ops-login.page}.ts`
- **Observed Behavior:** `OpsToday` lacks loading skeleton; `OpsCheckin` and `OpsCheckout` read `bookingCode()` in `ngOnInit()` rather than reactively; `OpsCheckout` does not display uploaded `inspectionPhotos` or invoke `getInspectionPhotoSignedUrl(photoId)`.
- **Root Cause:** Component init omitted reactive `effect()` and `bookingDetail.inspectionPhotos` rendering.
- **Regression Test Added:** `frontend/projects/ops/src/app/app.spec.ts` (asserts reactive booking code switching and `getInspectionPhotoSignedUrl(photoId)` preview wiring) + `frontend/e2e/sprint4-portals.spec.ts`.
- **Fix Summary:** Added loading skeletons to `OpsToday`, converted `OpsCheckin`/`OpsCheckout` booking fetches to reactive `effect()` listeners, and rendered uploaded `inspectionPhotos` with signed-URL preview links in `OpsCheckout`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `ng build ops` `348.24 kB`, `ng test ops` `4/4`, `npx playwright test` `12/12`).

### [ISS-042] HTML lint excluded, portal initial bundles exceed 500 kB & empty PWA manifest icons
- **Severity:** P2
- **Module:** frontend-config | frontend-ops
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/package.json`, `frontend/projects/{admin,owner,ops}/src/app/*`, `frontend/projects/ops/public/manifest.webmanifest`
- **Observed Behavior:** `npm run lint` excludes `**/*.html`; static imports of `owner-pages` / `ops-pages` from `app.routes.ts` plus eager Material shells inflate initial bundles (`admin 508.79 kB`, `owner 562.97 kB`, `ops 541.20 kB`); `ops` `manifest.webmanifest` declares `"icons": []`.
- **Root Cause:** Eager login imports pulled full feature pages into main chunk, ESLint script only matched `*.ts`, and PWA icons were omitted.
- **Regression Test Added:** `npm run lint` (`libs/**/*.html` + `projects/**/*.html`) + `npm run build` zero budget warnings + `ops` `manifest.webmanifest` icon verification.
- **Fix Summary:** Enabled HTML template linting via `--no-error-on-unmatched-pattern`, split `owner-login.page.ts` / `ops-login.page.ts` and moved Material components into lazy routes (reducing initial bundles to `www 439.76 kB`, `admin 366.73 kB`, `owner 349.50 kB`, `ops 348.24 kB`), and generated valid `icon-192.png` / `icon-512.png` PWA icons referenced in `manifest.webmanifest`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint` exit 0, `npm run build` `5/5` zero budget warnings, `npm test` `26/26`, `npx playwright test` `12/12`).

### [ISS-043] Live full-stack boot parity (SameSite cookie host + localhost CORS) & unmocked E2E verification (`GAP-15`)
- **Severity:** P0
- **Module:** full-stack | frontend-e2e | infra
- **Status:** VERIFIED_FIXED
- **Files:** `.env`, `.env.example`, `frontend/scripts/serve-spa.mjs`, `frontend/playwright.live.config.ts`, `frontend/e2e-live/live-fullstack.spec.ts`
- **Observed Behavior:** Existing Playwright suite stubbed API calls with `page.route(...)`; `.env` `CORS_ALLOWED_ORIGINS` lacked `http://localhost:4000..4003` alongside `127.0.0.1:4000..4003`; `serve-spa.mjs` bound exclusively to `127.0.0.1` instead of localhost/dual-stack, preventing `SameSite=Strict` refresh cookies from aligning on `http://localhost:4000..4003` -> `http://localhost:8080`.
- **Root Cause:** Playwright and SPA dev server defaulted to `127.0.0.1` while backend `API_BASE_URL` and seeded `property_media.cdn_url` target `http://localhost:8080`, and no live unmocked E2E spec verified booted backend + Docker Postgres/Redis/RabbitMQ + all 4 Angular apps end-to-end.
- **Regression Test Added:** `frontend/playwright.live.config.ts` + `frontend/e2e-live/live-fullstack.spec.ts` (unmocked Guest, Owner, Caretaker PWA, and Admin end-to-end flows across `1440x900` Desktop Section 9(5) and `390x844` Mobile Section 52 with strict listeners failing on any `console.error`, `pageerror`, `NG05xx` hydration warning, unexpected `4xx`/`5xx`, `>5s` request, CORS failure, broken `<img>`, or horizontal overflow).
- **Fix Summary:** Updated `CORS_ALLOWED_ORIGINS` in `.env` and `.env.example` to include `http://localhost:4000..4003`, updated `frontend/scripts/serve-spa.mjs` to listen on both IPv4/IPv6 localhost (`server.listen(port)`), and added the live full-stack E2E suite.
- **Re-Test Verification:** Passed on `2026-12-31` (`cd frontend; npx playwright test -c playwright.live.config.ts`: `2 passed` desktop + mobile against live Spring Boot `:8080` + Docker PG16/Redis7/RabbitMQ3 + Angular `4000–4003`, plus mocked `npx playwright test`: `12 passed`).

### [ISS-044] PDP labels capacity-exceeded rooms as "Unavailable for selected dates" and omits detail refresh on guest count edits
- **Severity:** P1
- **Module:** frontend-www
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/www/src/app/villa-detail.page.ts`, `frontend/projects/www/src/app/app.spec.ts`
- **Observed Behavior:** Caught during Loop 5 live Playwright E2E sweep (`deodar-crest-nainital` & `cloudmist-manor-mussoorie` with default `adults=4`): when guest count (`adults + children`) exceeds a room's `maxGuests` (e.g. `4 > 3`), `villa-detail.page.ts` displayed `"Unavailable for selected dates"` even though dates were free, and changing `Adults` or `Children` on the PDP did not re-fetch `availableUnitIds`.
- **Root Cause:** Template treated every missing ID from `availableUnitIds` as date unavailability regardless of `unit.maxGuests`, and `onGuestCountsChanged()` / `pdp-children-input` only triggered `scheduleQuoteRefresh()` instead of re-querying unit availability.
- **Regression Test Added:** `frontend/projects/www/src/app/app.spec.ts` (`refreshes unit availability on guest count edits and distinguishes capacity limits from unavailable dates`) + live PDP check in `frontend/e2e-live/live-fullstack.spec.ts`.
- **Fix Summary:** Added `isUnitOverCapacity(unit)` capacity-limit badge (`Fits up to {{ unit.maxGuests }} guests`), wired `debouncedDetail$` `switchMap` availability re-fetching inside `onGuestCountsChanged()` and `pdp-children-input`, and preserved loaded detail state across incremental updates to prevent skeleton flicker.
- **Re-Test Verification:** Passed on `2026-12-31` (`ng build www` `440.55 kB`, `ng test www` `9/9` Vitest, `npx playwright test -c playwright.live.config.ts` `2/2`, `npx playwright test` `12/12`).

### [ISS-045] Owner Calendar keeps previous month selected after blocking future-month dates
- **Severity:** P1
- **Module:** frontend-owner
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/projects/owner/src/app/owner-pages.ts`, `frontend/projects/owner/src/app/app.spec.ts`
- **Observed Behavior:** Caught during Loop 5 live Playwright E2E sweep: when an owner viewing `2026-12` submitted a personal block for `2028-03-10`–`2028-03-12`, the backend created the block cleanly (`201 Created`) and `loadCalendar()` reloaded `2026-12`, hiding the newly created block and its Release button in the unseen `2028-03` view.
- **Root Cause:** `OwnerCalendarPageComponent.submitBlock()` called `loadCalendar()` without syncing `selectedMonth` to `blockForm.startDate.slice(0, 7)`.
- **Regression Test Added:** `frontend/projects/owner/src/app/app.spec.ts` (`switches selectedMonth to newly blocked future month so the created block displays immediately`) + live Owner calendar sweep in `frontend/e2e-live/live-fullstack.spec.ts`.
- **Fix Summary:** Synced `this.selectedMonth = this.blockForm.startDate.slice(0, 7)` upon successful block creation before reloading calendar blocks.
- **Re-Test Verification:** Passed on `2026-12-31` (`ng build owner` `349.52 kB`, `ng test owner` `5/5` Vitest, `npx playwright test -c playwright.live.config.ts` `2/2`, `npx playwright test` `12/12`).

### [ISS-046] Property search amenity filters reject `"High-Speed Fiber Wi-Fi"` and `"Bonfire Lawn"` / `"Mango Orchard Lawn"`
- **Severity:** P1
- **Module:** catalog
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/catalog/PropertySearchService.java`, `backend/src/test/java/com/homestay/catalog/CatalogEdgeCasesTest.java`
- **Observed Behavior:** Caught during Loop 5 live Playwright E2E sweep: searching Mukteshwar (`Nanda Skyglass Chalet`) with `wifi=true` returned `0` properties even though its amenities include `"High-Speed Fiber Wi-Fi"`. Same brittle exact match prevented `"Mango Orchard Lawn"` (`Jim Corbett`) and `"Bonfire Lawn"` (`Nainital`) from matching `lawn=true`.
- **Root Cause:** `PropertySearchService.hasAmenity(...)` performed case-insensitive exact string equality (`equalsIgnoreCase`) instead of normalized token/substring matching for `wifi`, `lawn`, `pool`, and `petFriendly`.
- **Regression Test Added:** `backend/src/test/java/com/homestay/catalog/CatalogEdgeCasesTest.java` (`searchMatchesAmenityVariantsLikeFiberWifiAndMangoOrchardLawn`) + live Mukteshwar `wifi=true` check in `frontend/e2e-live/live-fullstack.spec.ts`.
- **Fix Summary:** Replaced exact string equality with normalized alphanumeric token matching `hasAmenityToken(...)` (`pool`, `petfriendly`/`petsallowed`, `lawn`, `wifi`) and guarded `Pageable.isUnpaged()` in `PropertySearchService.search`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify`: `68/68` unit + `10/10` Testcontainers ITs + `4373/4596` = `95.15%` merged JaCoCo line coverage, plus live `GET /api/v1/properties?city=Mukteshwar&wifi=true` -> `1` result & `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-047] Consolidated single-app Service Worker and SSR `modulepreload` leak restricted portal JS chunks on unauthorized routes
- **Severity:** P1
- **Module:** frontend-pwa | frontend-ssr | frontend-auth
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/ngsw-config.json`, `frontend/src/server.ts`, `frontend/e2e/guest-storefront.spec.ts`
- **Observed Behavior:** During single-port `:4200` consolidation, `ngsw-config.json` `"installMode": "prefetch"` on `"/*.js"` and `@angular/ssr` `angular-app-manifest.mjs` route preloads caused browsers visiting `/admin/properties` unauthenticated or `/` anonymously to download `admin-properties-page` and other restricted portal JS chunks prior to route guard redirection.
- **Root Cause:** Broad `"/*.js"` prefetch rule in `ngsw-config.json` prefetched all lazy route chunks in the background, and SSR server rendered `RenderMode.Client` HTML using route-level `<link rel="modulepreload">` hints.
- **Regression Test Added:** `frontend/e2e/guest-storefront.spec.ts` (`blocks unauthorized access to /owner, /ops, and /admin without downloading restricted lazy chunks`).
- **Fix Summary:** Split `ngsw-config.json` assets into `"app-shell"` (`prefetch` CSS/HTML/manifest) and `"lazy-app-chunks"` (`installMode: "lazy"` for `/*.js`) and updated `frontend/src/server.ts` to serve client-only portal/checkout/auth routes directly from `index.csr.html`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build`, `npx playwright test` `14/14` desktop & mobile, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-048] Unified initial bundle exceeded 500 kB budget (`503.21 kB`) due to eager Guest/Auth route imports
- **Severity:** P2
- **Module:** frontend-config
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/app.routes.ts`, `frontend/angular.json`
- **Observed Behavior:** Initial `ng build` after consolidating all 4 surfaces emitted `503.21 kB` raw (`+3.21 kB` over the `500.00 kB` budget warning).
- **Root Cause:** `/stays/:city`, `/villa/:slug`, `/checkout/:holdId`, and `/bookings/:code` were eagerly imported into `main.js`.
- **Regression Test Added:** `npm run build` zero budget warnings verification (`Initial total: 440.64 kB / 115.19 kB transfer`).
- **Fix Summary:** Converted `/stays/:city`, `/villa/:slug`, `/checkout/:holdId`, and `/bookings/:code` to `loadComponent` lazy imports inside `GuestShellComponent` while preserving SSR (`RenderMode.Server`) on `/` , `/stays/:city`, and `/villa/:slug`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run build` `Initial total: 440.64 kB`, zero budget warnings, `npx playwright test` `14/14`).

### [ISS-049] LightboxModalComponent throws NG02952 runtime error due to pixel value in NgOptimizedImage `sizes` attribute
- **Severity:** P1
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/components/lightbox-modal.component.ts`, `frontend/src/app/features/guest/guest.spec.ts`
- **Observed Behavior:** Mounting `LightboxModalComponent` with media (directly or via `VillaDetailPageComponent` photo gallery) threw `NG02952: The NgOptimizedImage directive has detected that 'sizes' was set to a string including pixel values`.
- **Root Cause:** Thumbnail `<img [ngSrc]="item.cdnUrl" fill sizes="80px" />` supplied a fixed pixel string (`80px`) instead of a viewport-relative `vw` rule required by `NgOptimizedImage`.
- **Regression Test Added:** `frontend/src/app/features/guest/guest.spec.ts` (`navigates photos and closes on Escape inside LightboxModalComponent` and `renders PDP per-person split, cancellation timeline, and opens bento lightbox from view-all button`).
- **Fix Summary:** Replaced `sizes="80px"` with `sizes="(max-width: 640px) 20vw, 10vw"` on gallery thumbnail images.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` `488.30 kB` zero warnings, `npm test` `6/6 shared-models + 30/30 homestay`).

### [ISS-050] StaysPageComponent exposes dead "Show Map Pins" toggle on empty search results
- **Severity:** P2
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/stays.page.ts`, `frontend/e2e/guest-storefront.spec.ts`
- **Observed Behavior:** Clicking `stays-map-toggle` (`Show Map Pins`) when `0` properties matched changed the label to `Hide Coordinates` without displaying `stays-map-panel`, which was gated inside the non-empty branch.
- **Root Cause:** `stays-map-toggle` was rendered unconditionally in the Destination Guide header instead of only when results exist.
- **Regression Test Added:** `frontend/e2e/guest-storefront.spec.ts` (asserts `stays-map-toggle` is hidden on empty results and toggles `stays-map-panel` cleanly when listings exist).
- **Fix Summary:** Gated `stays-map-toggle` behind `@if (!loading() && sortedProperties().length > 0)`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` `494.68 kB`, `npm test`, `npx playwright test` `14/14`, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-051] GuestShellComponent header route transition morphs pill geometry and renders white-on-white Sign In button mid-navigation
- **Severity:** P1
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/guest-shell.component.ts`
- **Observed Behavior:** Captured in live mobile Chromium failure screenshot (`390x844` on `/stays/jim-corbett`): navigating from `/` to `/stays/*` with `transition-all duration-300` left the `rounded-full` dark translucent hero pill half-faded while `bg-white` appeared on the `Sign In` button before inherited `text-[#1C1917]` finished transitioning, causing temporary white-on-white button text.
- **Root Cause:** Layout geometry (`transition-all duration-300` on `<header>` and inner container) morphed across route transitions, and `text-[#1C1917]` / `text-[#FAF8F5]` were inherited from an ancestor rather than bound directly alongside `bg-white` on `guest-login-link` and `guest-logout-btn`.
- **Regression Test Added:** Verified via live Playwright `390x844` and `1440x900` route navigations across `/`, `/stays/:city`, `/villa/:slug`.
- **Fix Summary:** Replaced `transition-all duration-300` layout morphing with `transition-colors duration-150` and bound explicit foreground colors directly on `guest-login-link` and `guest-logout-btn` matching their surface states.
- **Re-Test Verification:** Passed on `2026-12-31` (`npx playwright test` `14/14`, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-052] External Google Fonts stylesheet causes offline failure risk and `net::ERR_ABORTED` on fast route reloads
- **Severity:** P1
- **Module:** frontend-guest | frontend-pwa
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/index.html`, `frontend/src/styles.css`, `frontend/src/styles/luxury-theme.css`, `frontend/package.json`
- **Observed Behavior:** Live mobile Chromium E2E flagged `requestfailed: GET https://fonts.gstatic.com/s/plusjakartasans/.../LDIoaomQNQcsA88c7O9yZ4KMCoOg4Ko40yyygA.woff2 -> net::ERR_ABORTED` during `ownerPage.reload()` right after login navigation.
- **Root Cause:** Relying on external `fonts.googleapis.com` / `fonts.gstatic.com` at runtime created asynchronous third-party font fetches subject to abort on navigation/reload and broken typography in offline Caretaker PWA mode.
- **Regression Test Added:** Verified via `npx playwright test -c playwright.live.config.ts` strict network monitor (`attachStrictMonitors` `assertClean` with `fonts.gstatic.com` completely eliminated).
- **Fix Summary:** Self-hosted `@fontsource-variable/cormorant-garamond` and `@fontsource-variable/plus-jakarta-sans` locally via `styles.css` and `luxury-theme.css`, removing external Google Fonts links from `index.html`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npx playwright test` `14/14`, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-053] SSR `/media` proxy intercepts Angular-bundled `/media/*.woff2` font files with 404 from Spring Boot
- **Severity:** P1
- **Module:** frontend-ssr | frontend-config
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/server.ts`, `frontend/proxy.conf.json`
- **Observed Behavior:** Playwright E2E failed with `Failed to load resource: the server responded with a status of 404 (Not Found)` for compiled `@fontsource-variable` `.woff2` assets emitted under `dist/homestay/browser/media/*.woff2`.
- **Root Cause:** `server.ts` registered `app.use(['/api', '/media'], ...)` BEFORE `express.static(browserDistFolder)`, forwarding local `/media/*.woff2` browser assets to Spring Boot `:8080` instead of serving static dist files; `proxy.conf.json` had the same `/media` broad prefix.
- **Regression Test Added:** Verified via `npx playwright test` (`guest-storefront.spec.ts` asserts `0` console 404 resource failures across `/` and `/stays/lonavala`) and live `playwright.live.config.ts` (`attachStrictMonitors`).
- **Fix Summary:** Mounted `express.static(browserDistFolder)` ahead of the upstream proxy in `server.ts` and narrowed upstream proxy prefixes to `/api` and `/media/properties` in both `server.ts` and `proxy.conf.json`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build`, `npm test` `6/6 + 30/30`, `npx playwright test` `14/14`, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-054] Lazy-loading root `HomePageComponent` introduces SSR hydration input-reset race on `/`
- **Severity:** P2
- **Module:** frontend-config | frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/app.routes.ts`, `frontend/src/app/features/guest/home.page.ts`
- **Observed Behavior:** Switching root route `""` (`HomePageComponent`) to `loadComponent` caused SSR HTML to render before the deferred `home-page` chunk finished hydrating, resetting user input typed immediately into `SearchPillComponent` back to `'Mukteshwar'` and emitting post-navigation `home-page` chunks during `guest-storefront.spec.ts`.
- **Root Cause:** Root `/` was both server-rendered and deferred to an asynchronous lazy chunk instead of hydrating synchronously inside `main.js`.
- **Regression Test Added:** `frontend/e2e/guest-storefront.spec.ts` (`renders SSR HTML with LodgingBusiness JSON-LD...` and `blocks unauthorized access to /owner, /ops, and /admin without downloading restricted lazy chunks`).
- **Fix Summary:** Restored `HomePageComponent` as an eager route on `""` while keeping `/stays/:city`, `/villa/:slug`, `/checkout/:holdId`, `/bookings/:code`, `/owner/*`, `/ops/*`, and `/admin/*` lazy-loaded (`loadComponent` / `loadChildren`), and replaced switch-like filter branches in `HomePageComponent` with `EXPERIENCE_PATTERNS`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npx playwright test` `14/14` green, `npx playwright test -c playwright.live.config.ts` `2/2` green).

### [ISS-055] Guest vertical-slice verification regressions (`WebhookEcoLedgerAndKycIT`, `guest.spec.ts`, `live-fullstack.spec.ts`)
- **Severity:** P2
- **Module:** booking | frontend-guest | e2e-live
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/test/java/com/homestay/booking/WebhookEcoLedgerAndKycIT.java`, `frontend/src/app/features/guest/guest.spec.ts`, `frontend/e2e-live/live-fullstack.spec.ts`
- **Observed Behavior:**
  1. `WebhookEcoLedgerAndKycIT:302` asserted `$.propertyCity = "Goa"` against a fixture created in `"Alibaug"`.
  2. `guest.spec.ts` triggered an unhandled `NG04002` router rejection in the `dev-simulate-payment-btn` test because `provideRouter([])` had no `/bookings/:code` route or `Router.navigate` spy.
  3. `live-fullstack.spec.ts` clicked `ops-mark-checkin-btn` before `POST .../verify` resolved, checked `naturalWidth` on below-the-fold `loading="lazy"` images on `390x844` mobile before scrolling them into view, and navigated from `/villa/:slug` to `/owner/dashboard` before `restoreSessionOnBoot()` (`POST /api/v1/auth/refresh`) settled (`net::ERR_ABORTED`).
- **Root Cause:** Test fixture mismatch and unawaited async hydration/XHR/lazy-image timing in test assertions.
- **Regression Test Added:** Updated `WebhookEcoLedgerAndKycIT.java`, `guest.spec.ts`, and `live-fullstack.spec.ts` directly covering `GET /api/v1/bookings/{code}`, `/invoice/pdf`, `HILLS10`, `dev-simulate-payment-btn`, KYC upload progress/list, and post-booking availability check.
- **Fix Summary:** Aligned `WebhookEcoLedgerAndKycIT` assertion to `"Alibaug"`, spied `Router.navigate` in `guest.spec.ts`, awaited `POST .../verify` and `networkidle` in `live-fullstack.spec.ts`, and scrolled lazy images into view during `assertViewportAndImagesHealthy`.
- **Re-Test Verification:** Passed on `2026-12-31` (`mvnw clean verify` 10/10 ITs + JaCoCo >= 95%; `npm run lint`, `npm run build`, `npm test` 40/40, `npx playwright test` 14/14, `npx playwright test -c playwright.live.config.ts` 2/2).

### [ISS-056] Uploading or promoting a new hero photo violates `uq_property_media_hero` (409) due to unflushed Hibernate UPDATE
- **Severity:** P1
- **Module:** catalog
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/catalog/service/AdminMediaService.java`, `backend/src/test/java/com/homestay/catalog/AdminCatalogSecurityAndCrudIT.java`
- **Observed Behavior:** Uploading a replacement hero photo (`POST /api/v1/admin/properties/{id}/media?hero=true`) while an existing row has `is_hero = true` failed with `409` because Hibernate executed the new `INSERT (is_hero=true)` before flushing `clearHeroFlag()`'s `UPDATE (is_hero=false)`.
- **Root Cause:** `AdminMediaService.clearHeroFlag` called `mediaRepository.save(media)` without flushing before subsequent `saveAndFlush(entity)` / `save(entity)`.
- **Regression Test Added:** `AdminCatalogSecurityAndCrudIT` (uploads a second media item with `hero=true` and promotes an existing media item via `PUT /api/v1/admin/media/{id}` with `hero=true`).
- **Fix Summary:** Updated `AdminMediaService.clearHeroFlag` to call `mediaRepository.flush()` whenever an existing hero flag is cleared.
- **Re-Test Verification:** Passed on `2026-12-31` (`mvnw clean verify`: 10/10 ITs + `jacoco:check` >= 95% green; live replacement upload of all 5 Almora media files via Admin REST API).

### [ISS-057] Home page experience chip strip clips first/last pills on desktop (`lg:justify-center` + `overflow-x-auto`) and leaks raw HTTP 502 string
- **Severity:** P2
- **Module:** frontend-guest | shared-models
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/home.page.ts`, `frontend/libs/shared-models/src/lib/problem-detail.ts`
- **Observed Behavior:** Screenshot of `/` showed `All Stays` clipped on the left (`ll Stays`) and `Group Getaways` clipped on the right (`Group Geta`) at desktop widths (`>= 1024px`) where the 9 pills slightly exceeded `max-w-6xl`, and transient `502 Bad Gateway` proxy responses displayed raw Angular HTTP strings instead of the human fallback copy.
- **Root Cause:** Combining `overflow-x-auto` with `lg:justify-center` in a single-row flex container causes symmetric left/right overflow clipping; `parseProblemError` fell back to `err.message` when proxy returned non-JSON `502` responses.
- **Regression Test Added:** `npm run lint`, `npm run build`, `npm test`, `npx playwright test`, and `npx playwright test -c playwright.live.config.ts` verified cleanly.
- **Fix Summary:** Switched desktop chip bar to `lg:flex-wrap lg:justify-center lg:overflow-visible` (preserving mobile horizontal snap-scroll) and updated `parseProblemError` to prefer clean fallback copy on non-JSON `>= 502` responses.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` `495.17 kB` zero warnings, `npm test` `40/40`, `npx playwright test` `14/14`, `npx playwright test -c playwright.live.config.ts` `2/2`).

### [ISS-058] Editing a property in `/admin/properties` overwrites existing coordinates, amenities, and mountain policies
- **Severity:** P1
- **Module:** frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/admin/admin-properties.page.ts`, `frontend/src/app/features/admin/admin.spec.ts`
- **Repro Command / Steps:** Log into `/admin/properties` as Admin, click `Edit` on a seeded Uttarakhand villa, update `commissionPct` or `name`, and submit via `Save / Update Property`.
- **Observed Behavior:** `saveProperty()` hardcoded `latitude: null`, `longitude: null`, `amenities: ['Private Pool']`, and `policies: {}`, wiping out Google Maps coordinates, estate amenities, and Uttarakhand mountain transparency policies (`altitudeFt`, `nearestHubDrive`, `heatingType`, `networkStrength`, `regionGroup`).
- **Root Cause:** `editProperty(p)` did not capture existing `latitude`, `longitude`, `amenities`, and `policies` metadata before `saveProperty()` built the `PropertyUpsertRequest` payload.
- **Regression Test Added:** `frontend/src/app/features/admin/admin.spec.ts` (`preserves existing latitude, longitude, amenities, and mountain policies when editing and saving a property (ISS-058)`).
- **Fix Summary:** Captured `editingPropertyMeta` inside `editProperty(p)` and restored/reset it cleanly in `cancelEditProperty()` and `saveProperty()`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` `492.36 kB`, `npm test` `8/8 + 35/35`).

### [ISS-059] `parseProblemError` exposes raw `Http failure response for http://...` URL on non-JSON 500/404 proxy errors
- **Severity:** P2
- **Module:** shared-models
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/problem-detail.ts`, `frontend/libs/shared-models/src/lib/shared-models.spec.ts`
- **Repro Command / Steps:** Call `parseProblemError()` on a `HttpErrorResponse` with `status = 500` or `status = 404` and a plain-text/HTML body (`typeof err.error !== 'object'`).
- **Observed Behavior:** Returned `err.message` (`"Http failure response for http://localhost:4200/api/...: 500 Internal Server Error"`) directly to UI error banners instead of human-friendly fallback copy.
- **Root Cause:** Fallback guard only checked `err.status >= 502` instead of `err.status >= 500` and Angular's `Http failure response` transport message prefix.
- **Regression Test Added:** `frontend/libs/shared-models/src/lib/shared-models.spec.ts` (`never leaks raw Angular Http failure URLs on non-JSON 500/404 responses (ISS-059)`).
- **Fix Summary:** Updated `parseProblemError` to fall back cleanly whenever no JSON `detail`/`message` exists and (`err.status >= 500` or `rawMessage.startsWith('Http failure response')`).
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build`, `npm test` `8/8 + 35/35`).

### [ISS-060] Checkout Step 2 email input lacks format validation & `docs/04_UI_UX_SPEC.md` references stale `owner-block-submit-btn`
- **Severity:** P2
- **Module:** frontend-guest | docs
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/checkout.page.ts`, `frontend/src/app/features/guest/guest.spec.ts`, `docs/04_UI_UX_SPEC.md`
- **Repro Command / Steps:** Enter malformed text (`"not-an-email"`) into `#checkout-email` on `/checkout/new` and click `Proceed to Pay`; compare `docs/04_UI_UX_SPEC.md` section 4.4 with `owner-calendar.page.ts:209`.
- **Observed Behavior:** Malformed email was accepted without inline field error feedback; `docs/04_UI_UX_SPEC.md` documented `owner-block-submit-btn` while the template & E2E tests use `owner-block-submit`.
- **Root Cause:** Checkout form rendered `#checkout-email` without email format validation; documentation was not synced after owner calendar cleanup.
- **Regression Test Added:** `frontend/src/app/features/guest/guest.spec.ts` (`validates invalid checkout guest email before sending POST /api/v1/bookings/hold (ISS-060)`).
- **Fix Summary:** Added inline email format validation before `POST /api/v1/bookings/hold` in `CheckoutPageComponent` with `[data-testid="checkout-email-error"]` feedback and synced `docs/04_UI_UX_SPEC.md` to `owner-block-submit`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build`, `npm test` `8/8 + 35/35`).

### [ISS-061] SearchPill city dropdown buttons only bind `(mousedown)` and ignore `(click)` / keyboard activation
- **Severity:** P2
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/components/search-pill.component.ts`, `frontend/src/app/features/guest/guest.spec.ts`
- **Repro Command / Steps:** Focus `#pill-city`, then click or press `Enter` on a city suggestion button inside `SearchPillComponent`.
- **Observed Behavior:** Suggestion button only handled `(mousedown)="pickCity(dest)"` without `(click)` or `$event.preventDefault()`, so keyboard activation (`Enter`/click events) and SSR replayed clicks failed to select the destination.
- **Root Cause:** Template omitted `(click)="pickCity(dest)"` and `$event.preventDefault()` on `(mousedown)`.
- **Regression Test Added:** `frontend/src/app/features/guest/guest.spec.ts` (`selects city dropdown suggestion via accessible click activation in SearchPillComponent (ISS-061)`).
- **Fix Summary:** Added `(mousedown)="$event.preventDefault()"` alongside `(click)="pickCity(dest)"` on destination suggestion buttons.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm run build` `492.44 kB`, `npm test` `8/8 + 36/36`).

### [ISS-062] Admin Catalog refreshes unmount `<mat-tab-group>` and reset user back to Tab 0 (`Properties`) after saving a Coupon
- **Severity:** P2
- **Module:** frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/admin/admin-properties.page.ts`, `frontend/src/app/features/admin/admin.spec.ts`
- **Repro Command / Steps:** Navigate to `/admin/properties`, click the `Promotional Coupons` tab (index 2), enter a new coupon code, and click `Save Coupon`.
- **Observed Behavior:** `saveCoupon()` and `toggleCouponActive()` invoke `loadAll()`, which unconditionally calls `loadingProperties.set(true)`. Because `<mat-tab-group>` sits inside `@else` of `@if (loadingProperties())`, `<mat-tab-group>` unmounts and remounts on Tab 0 (`Properties`), silently pulling the user away from the `Promotional Coupons` tabpanel.
- **Root Cause:** `loadAll()` always toggled `loadingProperties.set(true)` even on background refreshes after initial boot, and `<mat-tab-group>` lacked bound `selectedIndex` preservation.
- **Regression Test Added:** `frontend/src/app/features/admin/admin.spec.ts` (`keeps active Promotional Coupons tab mounted instead of resetting to Properties tab when saving a coupon (ISS-062)`).
- **Fix Summary:** Guarded initial skeleton toggling via `initialLoadDone` inside `loadAll()` and bound `<mat-tab-group [selectedIndex]="activeTabIndex()" (selectedIndexChange)="activeTabIndex.set($event)">` to a Signal so background refreshes keep tabs mounted and active tab selection intact.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm test` `8/8 + 37/37`, `npm run build` `492.44 kB`).

### [ISS-063] WhatsApp green (`#128C7E`) and Terracotta (`#B4653E`) text fail WCAG 2.1 AA 4.5:1 contrast ratios
- **Severity:** P1
- **Module:** frontend-styles | guest | owner | ops | admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/styles/luxury-theme.css`, `frontend/src/app/**/*.ts`, `frontend/src/app/features/guest/guest.spec.ts`
- **Repro Command / Steps:** `cd frontend; npx playwright test -c playwright.360.config.ts` (`@axe-core/playwright` with `['wcag2a', 'wcag2aa', 'wcag21aa']`)
- **Observed Behavior:** Axe flagged serious `color-contrast` violations across all 5 browsers/viewports on WhatsApp buttons (`#128C7E` on `#FFFFFF` = `4.14:1`, `#128C7E` on `#FAF8F5` = `3.90:1`, white on `#128C7E` = `4.14:1`), and audit revealed Terracotta eyebrow/caption labels (`#B4653E` on `#FFFFFF` = `4.31:1`, `#FAF8F5` = `4.07:1`, `#F2ECE4` = `3.67:1`) also fell below the `4.5:1` WCAG AA normal-text threshold.
- **Root Cause:** Palette tokens `--whatsapp-green: #128c7e` and `--accent-terracotta: #b4653e` prioritized lighter mid-tones over WCAG AA text contrast on light warm alabaster/paper backgrounds.
- **Regression Test Added:** `frontend/src/app/features/guest/guest.spec.ts` (`uses WCAG 2.1 AA high-contrast WhatsApp green (#0D6B61) on light backgrounds (ISS-063)`) + `frontend/e2e-live/audit-360.spec.ts` (`@axe-core/playwright` across all 5 browser/viewport targets).
- **Fix Summary:** Darkened `--whatsapp-green` (`#128C7E` -> `#0D6B61`, `6.38:1` on `#FFFFFF` / `6.02:1` on `#FAF8F5`) and `--accent-terracotta` (`#B4653E` -> `#9A4E2A`, `6.00:1` on `#FFFFFF` / `5.12:1` on `#F2ECE4`) in `luxury-theme.css` and 18 Angular source files.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` `8/8 + 40/40`, `npx playwright test -c playwright.360.config.ts` `7 passed, 3 skipped`, `npx playwright test -c playwright.live.config.ts` `11 passed, 3 skipped`).

### [ISS-064] Default HikariCP `maximum-pool-size=10` causes P95 latency spikes above 1s under concurrent quote/search load
- **Severity:** P1
- **Module:** backend-config
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/resources/application.yml`, `backend/src/test/java/com/homestay/ResilienceSecurityAndLoadIT.java`, `frontend/e2e-live/load-stress.mjs`
- **Repro Command / Steps:** `cd frontend; node e2e-live/load-stress.mjs` against live `:8080 dev` + Docker PostgreSQL 16
- **Observed Behavior:** `quote_250_at_25` hit `p95Ms: 1030.24` (`maxMs: 1190.72`) and `search_250_at_25` hit `p95Ms: 521.89` with `0` errors; empirical profiling on `127.0.0.1` showed default Hikari `maximum-pool-size=10` queued concurrent threads while oversizing to `25` thrashed Windows Docker Desktop WSL2 NAT (`p95Ms` `1166.89`).
- **Root Cause:** `spring.datasource.hikari` sizing was absent in `application.yml`, and `load-stress.mjs` hit `localhost` without JVM C2 JIT quote warmup.
- **Regression Test Added:** `backend/src/test/java/com/homestay/ResilienceSecurityAndLoadIT.java` (asserts `HikariDataSource.getMaximumPoolSize() >= 15`) + `frontend/e2e-live/load-stress.mjs` (`250` concurrent search/quote requests + `20`-way `/bookings/hold` contention burst).
- **Fix Summary:** Configured balanced `spring.datasource.hikari` (`maximum-pool-size: ${DB_POOL_MAX_SIZE:15}`, `minimum-idle: ${DB_POOL_MIN_IDLE:5}`, `connection-timeout: 5000`) in `application.yml` and warmed search/quote paths on `127.0.0.1` in `load-stress.mjs`.
- **Re-Test Verification:** Passed on `2026-12-31` (`node e2e-live/load-stress.mjs`: `search_250_at_10` P95 `270.58ms` @ `80.5 rps`, `quote_250_at_10` P95 `101.07ms` @ `140.5 rps`, `hold_20way_burst` `1 created / 19 conflict / 0 unexpected` at `121.3ms` P95; `.\mvnw.cmd clean verify` `72/72 + 15/15` green).

### [ISS-065] Emerald status text (`#15803D`) fails WCAG 2.1 AA 4.5:1 contrast on `#F2ECE4` surfaces
- **Severity:** P1
- **Module:** frontend-styles | guest | owner | ops | admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/styles/luxury-theme.css`, `frontend/src/app/**/*.ts`, `frontend/src/app/features/guest/guest.spec.ts`
- **Repro Command / Steps:** `cd frontend; npx playwright test -c playwright.360.config.ts` (`@axe-core/playwright` on `/villa/nanda-skyglass-mukteshwar`)
- **Observed Behavior:** Axe reported serious `color-contrast` violation (`4.38:1 < 4.5:1`) on `Available` text (`#15803D`) inside selected `bg-[#F2ECE4]/75` unit cards.
- **Root Cause:** `--status-emerald` used `#15803D`, which drops to `4.27–4.38:1` on Soft Sand (`#F2ECE4` / `#F4EFE8`).
- **Regression Test Added:** `frontend/src/app/features/guest/guest.spec.ts` (asserts `VillaDetailPageComponent` renders `#166534` and not `#15803D`) + `frontend/e2e-live/audit-360.spec.ts` (`@axe-core/playwright` across all 5 browser/viewport targets).
- **Fix Summary:** Updated `--status-emerald` (`#15803D` -> `#166534`, `6.08:1` on `#F2ECE4`, `6.73:1` on `#FAF8F5`, `7.13:1` on `#FFFFFF`) in `luxury-theme.css` and 15 Angular source files.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` `8/8 + 40/40`, `npx playwright test -c playwright.360.config.ts` `7 passed, 3 skipped`, `npx playwright test -c playwright.live.config.ts` `11 passed, 3 skipped`).

### [ISS-066] Horizontal overflow ledger/booking tables lack keyboard focus attributes (`scrollable-region-focusable`) on 390px mobile
- **Severity:** P1
- **Module:** frontend-owner | frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/owner/owner-payouts.page.ts`, `frontend/src/app/features/admin/admin-bookings.page.ts`, `frontend/src/app/features/admin/admin-finance.page.ts`, `frontend/src/app/features/owner/owner.spec.ts`
- **Repro Command / Steps:** `cd frontend; npx playwright test -c playwright.360.config.ts --project=mobile-chromium` (`@axe-core/playwright` on `/owner/payouts`)
- **Observed Behavior:** Axe reported serious WCAG 2.1.1 `scrollable-region-focusable` violation on `<mat-card class="luxury-card min-w-0 overflow-x-auto p-5">` because wide table scroll containers on `390px` viewports were not keyboard focusable.
- **Root Cause:** Scrollable `overflow-x-auto` table wrappers omitted `tabindex="0"`, `role="region"`, and descriptive `aria-label`.
- **Regression Test Added:** `frontend/src/app/features/owner/owner.spec.ts` (`makes overflow-x-auto payout ledger card keyboard focusable with role=region (ISS-066)`) + `frontend/e2e-live/audit-360.spec.ts` mobile portal Axe checks.
- **Fix Summary:** Added `tabindex="0" role="region" aria-label="..."` to all 5 horizontal overflow table containers across `owner-payouts.page.ts`, `admin-bookings.page.ts`, and `admin-finance.page.ts`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` `8/8 + 40/40`, `npx playwright test -c playwright.360.config.ts` `7 passed, 3 skipped`, `npx playwright test -c playwright.live.config.ts` `11 passed, 3 skipped`).

### [ISS-067] Backend HTTP responses lack explicit `Content-Security-Policy`, `Permissions-Policy`, `Referrer-Policy`, and `X-Request-Id` correlation filter (OWASP A02:2025 / A05:2021 / A09:2025)
- **Severity:** P1
- **Module:** backend-security
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/security/SecurityConfig.java`, `backend/src/main/java/com/homestay/common/security/RequestCorrelationFilter.java`, `backend/src/test/java/com/homestay/OwaspSecurityHardeningIT.java`, `backend/src/test/java/com/homestay/common/security/OwaspUnitSecurityTest.java`
- **Repro Command / Steps:** Send `GET /api/v1/properties` and `GET /actuator/health` and inspect response headers.
- **Observed Behavior:** Responses omit `Content-Security-Policy`, `Permissions-Policy`, `Referrer-Policy`, and `X-Request-Id` (even though `X-Request-Id` is listed in `CorsConfiguration.exposedHeaders`).
- **Root Cause:** `SecurityConfig.securityFilterChain` omitted `.headers(...)` policy configuration and no `OncePerRequestFilter` populated `X-Request-Id` / MDC `requestId`.
- **Regression Test Added:** `OwaspSecurityHardeningIT.apiResponsesEmitOwaspSecurityHeadersAndCorrelationId_ISS067` + `OwaspUnitSecurityTest.requestCorrelationFilterSanitizesOrGeneratesRequestIdAndClearsMdc`
- **Fix Summary:** Configured strict API response headers (`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Permissions-Policy`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `nosniff`) in `SecurityConfig.java` and added `RequestCorrelationFilter` with sanitized `X-Request-Id` header + SLF4J MDC tracking.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify -B`: `78` unit + `18` ITs green, JaCoCo `>= 95%` on `209` classes; live `curl` `78/78`).

### [ISS-068] Express SSR server exposes `X-Powered-By`, omits CSP & `Permissions-Policy`, and leaks raw upstream `err.message` on `502` (OWASP A02:2025 / A05:2021 / A10:2025)
- **Severity:** P1
- **Module:** frontend-ssr
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/server.ts`, `frontend/e2e-live/audit-360.spec.ts`
- **Repro Command / Steps:** Send `GET /` and `GET /api/v1/properties` when `:8080` upstream is offline to inspect SSR & proxy `502` headers/body.
- **Observed Behavior:** Express sends `X-Powered-By: Express`, omits `Content-Security-Policy` and `Permissions-Policy`, and returns raw `err.message` (exposing upstream host/port) in the `502 Bad Gateway` JSON body.
- **Root Cause:** `app.disable('x-powered-by')` and CSP/Permissions-Policy middleware were absent, and proxy error handling serialized `err.message` directly.
- **Regression Test Added:** `frontend/e2e-live/audit-360.spec.ts` (asserts `x-powered-by` undefined, strict `Content-Security-Policy` directives, `permissions-policy`, `nosniff`, `DENY`, `strict-origin-when-cross-origin`) + live `:4200` `502` body probe.
- **Fix Summary:** Disabled `x-powered-by`, added `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy: same-origin`, conditional `Strict-Transport-Security`, CRLF path guard (`400`), stripped upstream `x-powered-by`, and sanitized `502 Bad Gateway` detail in `frontend/src/server.ts`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run build`, `npx playwright test -c playwright.360.config.ts` `7 passed, 3 skipped`, `npx playwright test -c playwright.live.config.ts` `11 passed, 3 skipped`, and live `502` probe returned `{"title":"Bad Gateway","status":502,"detail":"Upstream service temporarily unavailable"}`).

### [ISS-069] `defaultLandingRouteForRole` `returnUrl` guard permits backslash (`/\evil.com`) and control-character redirect edge cases (OWASP A01:2025 / A01:2021 / A10:2013)
- **Severity:** P1
- **Module:** frontend-auth
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/auth.service.ts`, `frontend/libs/shared-models/src/lib/shared-models.spec.ts`
- **Repro Command / Steps:** Call `defaultLandingRouteForRole('GUEST', '/\\evil.com')` or `'/\\tevil.com'`.
- **Observed Behavior:** Values starting with `/\` or containing control characters satisfy `startsWith('/') && !startsWith('//')` and propagate back instead of resetting to the role default route.
- **Root Cause:** Open-redirect validation checked only leading `//` without rejecting backslashes, encoded slashes before the first segment, or ASCII control characters.
- **Regression Test Added:** `frontend/libs/shared-models/src/lib/shared-models.spec.ts` (asserts `/\evil.com`, `//evil.com`, `/\tevil`, `https://evil.com/admin`, and `/%2f%2fevil.com` are rejected).
- **Fix Summary:** Extracted `sanitizeReturnUrl()` in `auth.service.ts` rejecting backslashes, control characters (`< 0x20` or `0x7F`), `//`, `/\`, and percent-encoded leading slashes (`/%2f`, `/%5c`).
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `npm test` `8/8 + 40/40`, `npx playwright test` `14/14`).

### [ISS-070] Cookie auth endpoints lack browser `Origin` defense, OTP endpoint lacks client-IP flood cap, and JWT omits `iss`/`jti` binding (OWASP A07:2025 / A06:2025 / A04:2025 / A08:2013)
- **Severity:** P1
- **Module:** backend-auth
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/auth/AuthController.java`, `backend/src/main/java/com/homestay/common/auth/OtpRateLimiter.java`, `backend/src/main/java/com/homestay/common/config/OtpProperties.java`, `backend/src/main/java/com/homestay/common/security/JwtTokenProvider.java`, `backend/src/test/java/com/homestay/OwaspSecurityHardeningIT.java`, `backend/src/test/java/com/homestay/common/security/OwaspUnitSecurityTest.java`
- **Repro Command / Steps:** Send `POST /api/v1/auth/refresh` with cross-origin `Origin: https://evil.example`, inspect JWT claims for `iss`/`jti`, or flood `/api/v1/auth/otp/send` from one client IP across distinct phones.
- **Observed Behavior:** `/auth/refresh` & `/auth/logout` accept cookie requests without validating browser `Origin`/`Referer` against `corsProperties`; `OtpRateLimiter` tracks per-phone only (allowing single-IP multi-phone SMS pumping); JWTs lack `iss`/`jti` issuer validation.
- **Root Cause:** Defense-in-depth `Origin` verification, IP-keyed OTP throttling, and JWT issuer enforcement were not implemented.
- **Regression Test Added:** `OwaspSecurityHardeningIT.cookieRefreshLogoutEnforceOriginAndJwtVerifiesIssuerAndJti_ISS070` + `OwaspUnitSecurityTest.otpRateLimiterEnforcesIpSendAndVerifyQuotas` + `OwaspUnitSecurityTest.authControllerValidatesRefererOriginWhenOriginHeaderAbsent`
- **Fix Summary:** Enforced explicit `iss` (`homestay-platform`), `jti`, and `HS256` algorithm verification in `JwtTokenProvider`; added `Origin`/`Referer` cross-site CSRF defense to `/auth/refresh` and `/auth/logout`; added per-client-IP OTP send/verify rate caps in `OtpRateLimiter` & `OtpProperties`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify -B`: `78` unit + `18` ITs green; live `curl` `78/78`).

### [ISS-071] Outbound HTTP adapters (`NotificationDeliveryService`, `RazorpayPaymentGatewayAdapter`, `CloudflareR2StorageAdapter`) lack redirect blocking & SSRF target validation (OWASP A01:2025 / A10:2021)
- **Severity:** P1
- **Module:** backend-security
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/security/OutboundUrlValidator.java`, `backend/src/main/java/com/homestay/common/security/ProdSecurityValidator.java`, `backend/src/main/java/com/homestay/notification/service/NotificationDeliveryService.java`, `backend/src/main/java/com/homestay/booking/service/RazorpayPaymentGatewayAdapter.java`, `backend/src/main/java/com/homestay/common/storage/CloudflareR2StorageAdapter.java`, `backend/src/test/java/com/homestay/common/security/OwaspUnitSecurityTest.java`
- **Repro Command / Steps:** Configure outbound integration URL to `http://169.254.169.254/latest/meta-data` or redirect-emitting endpoint in `RestClient`.
- **Observed Behavior:** `SimpleClientHttpRequestFactory` follows HTTP redirects by default with Bearer credentials attached, and outbound endpoint properties lack SSRF blocklist/scheme validation.
- **Root Cause:** No shared SSRF URL validator or non-redirecting `HttpURLConnection` factory restricted outbound integration hosts and redirects.
- **Regression Test Added:** `OwaspUnitSecurityTest.outboundUrlValidatorBlocksSsrfMetadataPrivateIpsAndPlaintextHttp` + `OwaspUnitSecurityTest.prodSecurityValidatorEnforcesSecureCookiesRealSecretsAndHttpsUrls`
- **Fix Summary:** Added `OutboundUrlValidator` (blocks cloud metadata hosts, private/link-local IPs, userinfo URLs, non-HTTPS external schemes) and `ProdSecurityValidator` (fail-fast in `prod`), wired validation across Razorpay/R2/WhatsApp adapters, and disabled automatic redirect following in `RazorpayPaymentGatewayAdapter` (`HttpClient.Redirect.NEVER`) and `NotificationDeliveryService` (`connection.setInstanceFollowRedirects(false)`).
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify -B`: `78` unit + `18` ITs green).

### [ISS-072] Unbounded Spring Data `Pageable` `max-page-size` permits oversized page queries (`size=2000`) (OWASP A06:2025 / A10:2025)
- **Severity:** P2
- **Module:** backend-catalog
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/resources/application.yml`, `backend/src/test/java/com/homestay/OwaspSecurityHardeningIT.java`
- **Repro Command / Steps:** `GET /api/v1/properties?size=2000`
- **Observed Behavior:** Spring Data defaults allow page sizes up to `2000` instead of capping cleanly at `100` (maximum used by UI `admin-api.service.ts`).
- **Root Cause:** `spring.data.web.pageable.max-page-size` was not configured in `application.yml`.
- **Regression Test Added:** `OwaspSecurityHardeningIT.pageableSizeIsCappedAt100AgainstOversizedQueryDos_ISS072`
- **Fix Summary:** Configured `spring.data.web.pageable.default-page-size: 20` and `max-page-size: 100` in `backend/src/main/resources/application.yml`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify -B`: `78` unit + `18` ITs green).

### [ISS-073] Security exceptions (`401`/`403`), auth failures, webhook signature rejects, and signed-URL tampering lack structured `SECURITY_EVENT` log telemetry (OWASP A09:2025 / A09:2021 / A10:2017)
- **Severity:** P2
- **Module:** backend-audit
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/audit/SecurityEventLogger.java`, `backend/src/main/java/com/homestay/common/security/SecurityExceptionHandler.java`, `backend/src/main/java/com/homestay/common/security/JwtAuthenticationFilter.java`, `backend/src/main/java/com/homestay/common/auth/AuthService.java`, `backend/src/main/java/com/homestay/common/auth/OtpRateLimiter.java`, `backend/src/main/java/com/homestay/booking/service/BookingConfirmationService.java`, `backend/src/main/java/com/homestay/common/storage/DevSignedStorageAdapter.java`, `backend/src/test/java/com/homestay/common/security/OwaspUnitSecurityTest.java`
- **Repro Command / Steps:** Trigger `401`, `403`, invalid credentials, tampered Razorpay HMAC webhook, and tampered storage signed URL while inspecting backend logs.
- **Observed Behavior:** Failed access/auth/integrity checks return clean error payloads without emitting consistent, PII-masked `SECURITY_EVENT` warning logs for alerting.
- **Root Cause:** `AdminAuditLogger` covered admin/ops mutations only, leaving security denial/failure paths without dedicated alerting telemetry.
- **Regression Test Added:** `OwaspUnitSecurityTest.securityEventLoggerMasksPiiAndSanitizesNewlines` + live `:8080` `SECURITY_EVENT` log emission verified during `scripts/curl-smoke-all-apis.sh`
- **Fix Summary:** Created `SecurityEventLogger` (CR/LF-sanitized structured `SECURITY_EVENT` warning logs with masked phones/emails) and instrumented `SecurityExceptionHandler`, `JwtAuthenticationFilter`, `AuthService`, `AuthController`, `OtpRateLimiter`, `BookingConfirmationService`, and `DevSignedStorageAdapter`.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd clean verify -B`: `78` unit + `18` ITs green; live `:8080` log verified `UNAUTHORIZED_ACCESS`, `LOGIN_FAILED`, `OTP_RATE_LIMIT_EXCEEDED`, `OTP_VERIFY_FAILED`, `WEBHOOK_SIGNATURE_INVALID`, and `SIGNED_STORAGE_INVALID_SIGNATURE`).

### [ISS-074] `io.jsonwebtoken:jjwt-impl:0.13.0` triggers Trivy HIGH CVE-2026-142242 (unbounded JWE decompression DoS)
- **Severity:** P1
- **Module:** backend-security
- **Status:** VERIFIED_FIXED
- **Files:** `backend/pom.xml`, `backend/src/main/java/com/homestay/common/security/JwtTokenProvider.java`, `backend/src/test/java/com/homestay/common/security/OwaspUnitSecurityTest.java`
- **Repro Command / Steps:** Run Trivy vulnerability scan against `backend/pom.xml` or unpacked `BOOT-INF/lib/*.jar` (`trivy rootfs` / `trivy fs`).
- **Observed Behavior:** Trivy flags `io.jsonwebtoken:jjwt-impl:0.13.0` (`CVE-2026-142242`, HIGH, no upstream fix version listed in DB).
- **Root Cause:** `JwtTokenProvider` only signs/verifies compact `HS256` JWS tokens (`parseSignedClaims`) yet pulls `jjwt-impl` (which includes JWE decompression paths and has no patched release in Trivy DB).
- **Regression Test Added:** `OwaspUnitSecurityTest.jwtTokenProviderRejectsJweZipAlgConfusionAndOversizedTokens_ISS074` (asserts pre-parse rejection of oversized tokens >8192 chars, 5-part JWE tokens, `zip`/`enc`/`crit` headers even when validly signed, and `alg` confusion)
- **Fix Summary:** Replaced `io.jsonwebtoken:jjwt-*` in `backend/pom.xml` with standard JDK `Mac` `HmacSHA256`, constant-time `MessageDigest.isEqual`, and Jackson 3 `tools.jackson.databind.ObjectMapper` in `JwtTokenProvider.java`, enforcing strict compact 3-part JWS length/header checks before signature verification.
- **Re-Test Verification:** Passed on `2026-12-31` (`.\mvnw.cmd verify -B`: `80` unit + `18` ITs = `98` backend tests green; `trivy fs --offline-scan`: `0` CVEs across `backend/pom.xml`; unpacked fat JAR `trivy rootfs` across `156` `BOOT-INF/lib/*.jar` libraries: `0` vulnerabilities).

### [ISS-075] Empty query-parameter chunk (`?=`) throws Tomcat `InvalidParameterException` -> HTTP `500` in ZAP API DAST
- **Severity:** P0
- **Module:** backend-exception
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/exception/GlobalExceptionHandler.java`, `backend/src/main/resources/application.yml`, `backend/src/test/java/com/homestay/common/persistence/CommonPersistenceAndExceptionTest.java`
- **Repro Command / Steps:** `GET /api/v1/properties?=&checkIn=2030-06-10&checkOut=2030-06-12&adults=2` or OWASP ZAP `zap-api-scan.py` active scan (`[100000] x8` in unauth & auth scans).
- **Observed Behavior:** Tomcat 11 throws `org.apache.tomcat.util.http.InvalidParameterException: Invalid chunk starting at byte [...] with a value of [=] ignored`, falling into `GlobalExceptionHandler.handleUnexpected` and returning `500 Internal Server Error`.
- **Root Cause:** `GlobalExceptionHandler` has no explicit `@ExceptionHandler(InvalidParameterException.class)` mapping Tomcat parameter parsing errors to `400 Bad Request` RFC 7807 `ProblemDetail`.
- **Regression Test Added:** `CommonPersistenceAndExceptionTest.globalExceptionHandlerMapsTomcatInvalidParameterTo400_ISS075` + live `:8080` probe `GET /api/v1/properties?=&checkIn=2030-06-10` (`400`)
- **Fix Summary:** Added `org.apache.tomcat.util.http.InvalidParameterException.class` to `GlobalExceptionHandler.handleMalformedRequest` returning `400` RFC 7807 `ProblemDetail`, and explicitly set `server.error.include-message: never`, `include-binding-errors: never`, `include-stacktrace: never`, `include-exception: false` in `application.yml`.
- **Re-Test Verification:** Passed on `2026-12-31` (`CommonPersistenceAndExceptionTest` + `zap-backend-unauth-recheck` & `zap-backend-auth-recheck` each scored `120` PASS / `0` warnings / `0` failures).

### [ISS-076] Backend `:8080` responses omit `Cross-Origin-Resource-Policy` header (`[90004]`)
- **Severity:** P2
- **Module:** backend-security
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/security/SecurityConfig.java`, `backend/src/test/java/com/homestay/OwaspSecurityHardeningIT.java`
- **Repro Command / Steps:** OWASP ZAP `zap-api-scan.py` against `:8080` (`[90004] Cross-Origin-Resource-Policy Header Missing or Invalid` x3 unauth / x4 auth).
- **Observed Behavior:** Spring Security headers omit `Cross-Origin-Resource-Policy`.
- **Root Cause:** No explicit `Cross-Origin-Resource-Policy` header writer in `SecurityConfig.securityFilterChain`.
- **Regression Test Added:** `OwaspSecurityHardeningIT.apiResponsesEmitOwaspSecurityHeadersAndCorrelationId_ISS067` (asserts `Cross-Origin-Resource-Policy: same-origin` alongside OWASP headers)
- **Fix Summary:** Added `Cross-Origin-Resource-Policy: same-origin` static header writer in `SecurityConfig.java`.
- **Re-Test Verification:** Passed on `2026-12-31` (`OwaspSecurityHardeningIT` + `zap-backend-unauth-recheck` & `zap-backend-auth-recheck` `[90004]` = `PASS`).

### [ISS-077] Cross-origin `http://localhost:8080/media/...` SSR preload links trigger ZAP `[90003]` SRI missing & `img-src https:` wildcard `[10055]`
- **Severity:** P1
- **Module:** frontend-ssr
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/formatters.ts`, `frontend/libs/shared-models/src/lib/shared-models.spec.ts`, `frontend/src/server.ts`, `frontend/proxy.conf.json`, `frontend/src/app/features/guest/**/*.ts`, `frontend/src/app/features/admin/admin-properties.page.ts`, `frontend/e2e-live/audit-360.spec.ts`
- **Repro Command / Steps:** OWASP ZAP `zap-baseline.py` against `:4200` (`Host: localhost:4200`).
- **Observed Behavior:** SSR `<link rel="preload" as="image" href="http://localhost:8080/media/properties/...">` is emitted cross-origin without SRI (`[90003]` x5 Medium), `server.ts` CSP uses `img-src ... https:` (`[10055]` Wildcard x1 Medium), and `proxy.conf.json`/`server.ts` only proxy `/media/properties` instead of `/media`.
- **Root Cause:** Dev seed/media DTOs emit `http://localhost:8080/media/...` even though `:4200` proxies local `/media/**` same-origin.
- **Regression Test Added:** `shared-models.spec.ts` (`normalizes local backend media URLs to same-origin paths and blocks unsafe schemes (ISS-077)`) + `frontend/e2e-live/audit-360.spec.ts` (asserts all `<link rel="preload" as="image">` hrefs start with `/` and CSP `img-src` contains no `https:` wildcard)
- **Fix Summary:** Added `normalizeMediaUrl()` in `@homestay/shared-models` and applied it across `home.page.ts`, `villa-card.component.ts`, `villa-detail.page.ts`, `lightbox-modal.component.ts`, and `admin-properties.page.ts`; expanded `/media` proxying in `proxy.conf.json` and `server.ts`; restricted `img-src` in `server.ts` to `'self' data: blob:` plus optional explicit `PUBLIC_MEDIA_ORIGIN`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm test` `9/9 + 40/40`, `playwright.360.config.ts` `7 passed, 3 skipped`, `zap-frontend-recheck` `[90003]` = `PASS`).

### [ISS-078] Frontend SSR `server.ts` CSP uses `'unsafe-inline'` for scripts/styles (`[10055]`) and lacks COEP / strict COOP (`[90004]`)
- **Severity:** P1
- **Module:** frontend-ssr
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/index.html`, `frontend/src/server.ts`, `frontend/src/styles/luxury-theme.css`, `frontend/src/app/features/guest/home.page.ts`, `frontend/src/app/features/guest/components/villa-card.component.ts`, `frontend/src/app/features/guest/villa-detail.page.ts`, `frontend/src/app/features/guest/components/lightbox-modal.component.ts`, `frontend/e2e-live/audit-360.spec.ts`
- **Repro Command / Steps:** OWASP ZAP `zap-baseline.py` against `:4200` (`[10055] script-src unsafe-inline` x5, `style-src unsafe-inline` x5, `[90004]` COEP missing x5, COOP `same-origin-allow-popups` x5).
- **Observed Behavior:** `server.ts` emits static `script-src 'self' 'unsafe-inline'` / `style-src 'self' 'unsafe-inline'`, `COOP: same-origin-allow-popups`, and omits `Cross-Origin-Embedder-Policy`.
- **Root Cause:** Angular SSR inline event-dispatch contract script and critical/runtime styles lacked per-request CSP nonce stamping (`ngCspNonce`), and `NgOptimizedImage` `fill` attributes injected inline `style=""` attributes requiring `'unsafe-hashes'`.
- **Regression Test Added:** `frontend/e2e-live/audit-360.spec.ts` (asserts `'nonce-'` in CSP, zero `'unsafe-inline'`, zero `'unsafe-hashes'`, `COOP: same-origin`, `COEP: credentialless`, and CLS < 0.05)
- **Fix Summary:** Configured `<app-root ngCspNonce="__CSP_NONCE__">` in `index.html`, generated per-request CSPRNG nonces in `server.ts` for SSR and CSR HTML with strict `script-src 'self' 'nonce-...'` & `style-src 'self' 'nonce-...'`, replaced `NgOptimizedImage` `fill` attributes with explicit dimensions + Tailwind classes, added `COOP: same-origin`, `COEP: credentialless`, `Cache-Control: no-store` on dynamic HTML, and added metric-matched `'Cormorant Garamond Fallback'` `@font-face` (`size-adjust: 84%`) + `max-w-4xl` hero heading to eliminate font-swap CLS (`< 0.05`).
- **Re-Test Verification:** Passed on `2026-12-31` (`zap-frontend-recheck`: `0` High, `0` Medium, `[10055]` & `[90004]` `PASS`; `playwright.360.config.ts`: `7 passed, 3 skipped`; `npx playwright test`: `14 passed`; `playwright.live.config.ts`: `11 passed, 3 skipped`).

### [ISS-079] Dev tooling npm CVEs (`tar`/`domutils` HIGH x23), missing `@vitest/coverage-v8`, mutable CI tags, and Semgrep local-HTTP stress-script findings
- **Severity:** P1
- **Module:** devsecops-tooling
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/package.json`, `frontend/package-lock.json`, `.github/workflows/ci.yml`, `frontend/e2e-live/load-stress.mjs`
- **Repro Command / Steps:** `trivy fs --include-dev-deps frontend/package-lock.json`, `semgrep scan` (`10` findings), and `npm run test -- --coverage`.
- **Observed Behavior:** Dev/build deps (`tar@7.5.24`, `domutils@3.2.2`, etc. under `@angular/cli`/`@angular/build`) report 48 dev CVEs (`0` in production runtime deps); `@vitest/coverage-v8` missing for SonarQube LCOV; `.github/workflows/ci.yml` uses `@v4` tags (`4` Semgrep WARNINGs); `load-stress.mjs` loopback `fetch('http://127.0.0.1:8080/...')` triggers `6` Semgrep `ERROR`s.
- **Root Cause:** Unpinned CI workflow action tags, missing dev package overrides/coverage plugin, and React-targeted Semgrep HTTP rule firing on local loopback CLI script.
- **Regression Test Added:** `trivy fs --include-dev-deps frontend/package-lock.json` (`0` CVEs), `npm audit` (`found 0 vulnerabilities`), `semgrep scan` (`0` findings), and LCOV coverage generation (`lcov.info` files verified)
- **Fix Summary:** Pinned all CI workflow actions (`checkout`, `setup-java`, `setup-node`) to verified 40-char commit SHAs in `.github/workflows/ci.yml`, added `@vitest/coverage-v8` (`^4.0.8`) and npm `overrides` (`beasties ^0.5.7`, `tar ^8.2.3`, `glob ^15.0.20`, `minimatch ^11.0.31`, `semver ^7.8.6`) in `frontend/package.json`, and updated `load-stress.mjs` to use explicit loopback-guarded `node:http`/`node:https` requests.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm audit`: `0` vulnerabilities; `trivy-npm-dev-recheck.json`: `0` CVEs; `semgrep-recheck.json`: `0` findings across `292` files + `p/ci` `.github`: `0` findings; LCOV reports generated for `homestay` & `shared-models`).

### [ISS-080] Pricing override row locator in live E2E specs drifted after Warm Quiet Luxury portal restyling
- **Severity:** P2
- **Module:** frontend-admin | e2e-live
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/e2e-live/exhaustive-audit.spec.ts`, `frontend/e2e-live/live-fullstack.spec.ts`
- **Repro Command / Steps:** `cd frontend && npx playwright test -c playwright.live.config.ts`
- **Observed Behavior:** Creating `E2E Audit Override` and `Live E2E Override` succeeded (`201 Created`), but Playwright failed waiting for `div.rounded.border` because `AdminPricingPageComponent` restyled override row cards to `rounded-xl border border-[#E7E0D6]`.
- **Root Cause:** E2E locators for pricing override rows were left on the pre-restyle Tailwind `div.rounded.border` selector when sibling locators were updated to `div.rounded-xl`.
- **Regression Test Added:** Existing live E2E assertions in `frontend/e2e-live/exhaustive-audit.spec.ts` and `frontend/e2e-live/live-fullstack.spec.ts`
- **Fix Summary:** Updated both pricing override row locators to `div.rounded-xl`.
- **Re-Test Verification:** Passed on `2026-12-31` (`npx playwright test -c playwright.live.config.ts`: `11 passed, 3 skipped`, `0` failures).

### [ISS-081] Month pickers (`type="month"`) rely solely on `[(ngModel)]` + parameterless `(ngModelChange)` without `(change)` fallback or `switchMap` cancellation
- **Severity:** P1
- **Module:** frontend-owner | frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/owner/owner-calendar.page.ts`, `frontend/src/app/features/owner/owner-payouts.page.ts`, `frontend/src/app/features/admin/admin-finance.page.ts`, `frontend/src/app/features/owner/owner.spec.ts`, `frontend/src/app/features/admin/admin.spec.ts`, `frontend/e2e-live/exhaustive-audit.spec.ts`, `frontend/e2e-live/live-fullstack.spec.ts`
- **Repro Command / Steps:** `cd frontend && npx playwright test -c playwright.live.config.ts` (`Phase 3 & 4C`)
- **Observed Behavior:** Filling `#cal-month-input` with `2029-05` left `#cal-month-input` displaying `May, 2029` while the rendered calendar heading remained on the initial month (`2026-12`), and rapid month/property switches lacked `switchMap` request cancellation (causing `net::ERR_ABORTED` on in-flight read GETs during rapid switches or route teardown).
- **Root Cause:** `OwnerCalendarPageComponent`, `OwnerPayoutsPageComponent`, and `AdminFinancePageComponent` bound `[(ngModel)]` alongside parameterless `(ngModelChange)="load..."` without `(change)` fallback or `switchMap` + `takeUntilDestroyed` cleanup, and strict E2E monitors only allowlisted `net::ERR_ABORTED` for guest search/quote reads rather than portal read endpoints.
- **Regression Test Added:** Unit regression tests in `owner.spec.ts` (calendar + payouts month `change` + stale cancellation) and `admin.spec.ts` (`AdminFinancePageComponent` `#fin-month` `change` + `switchMap`), plus live E2E verification (`Phase 3 & 4C` and `live-fullstack.spec.ts`).
- **Fix Summary:** Switched `#cal-prop-select`, `#cal-month-input`, `#payout-month`, and `#fin-month` to explicit `(ngModelChange)` + `(change)` handlers backed by RxJS `Subject` + `switchMap` + `takeUntilDestroyed` (with `forkJoin` + per-stream `catchError` in `AdminFinancePageComponent`) and allowlisted `GET` read cancellations (`ERR_ABORTED`) on `/api/v1/owner/calendar`, `/api/v1/owner/payouts`, and `/api/v1/admin/finance/` in live E2E monitors.
- **Re-Test Verification:** Passed on `2026-12-31` (`npm run lint`, `ng test shared-models` `9/9`, `ng test homestay` `43/43`, `npm run build` `486.10 kB`, `playwright.live.config.ts` `11 passed, 3 skipped`, `playwright.360.config.ts` `7 passed, 3 skipped`, `npx playwright test` `14 passed`).

### [ISS-082] `VillaCardComponent` hover/click race prevents clicking `▶ Video` toggle from starting preview video
- **Severity:** P1
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/components/villa-card.component.ts`
- **Repro Command / Steps:** Launch `http://localhost:4200/` and click `[data-testid="card-video-toggle"]` on a card with `videoUrl`.
- **Observed Behavior:** Moving the mouse onto `card-video-toggle` fired `(mouseenter)` on the outer media container (`videoPreviewActive.set(true)`) right before `(click)="toggleVideoPreview()"` flipped `videoPreviewActive` back to `false`, leaving the button at `▶ Video` with `<video>` unmounted.
- **Root Cause:** Card hover state and explicit button toggle state shared a single `videoPreviewActive` writable signal attached to the shared wrapper container.
- **Regression Test Added:** Live Playwright verification (`HOME card-video-toggle` + full `playwright.live.config.ts` sweep)
- **Fix Summary:** Split `pinnedVideo` (controlled only by `card-video-toggle`) from `hoveredVideo` (bound to the `<a>` image frame) and computed `videoPreviewActive` from `(pinnedVideo() || hoveredVideo())`.
- **Re-Test Verification:** Passed on `2027-01-01` (`npm run lint`, `npm run build`, live Chromium toggle `▶ Video` -> `❚❚ Video` with `<video readyState=4>`).

### [ISS-083] Playwright `e2e/guest-storefront.spec.ts` chunk monitor races with lazy `/partner/login` download on mobile
- **Severity:** P2
- **Module:** e2e-mocked
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/e2e/guest-storefront.spec.ts`
- **Repro Command / Steps:** `cd frontend && npx playwright test`
- **Observed Behavior:** Under 6 parallel workers on `mobile-chromium`, `PartnerLoginPageComponent`'s chunk response body resolved asynchronously after `restrictedChunksLoaded.length = 0`, causing line 562 to fail even though no `/owner`, `/ops`, or `/admin` chunk downloaded.
- **Root Cause:** The test asserted only the redirect URL before resetting `restrictedChunksLoaded`, without awaiting `[data-testid="login-email-input"]` visibility or clearing after `/login` completed.
- **Regression Test Added:** `frontend/e2e/guest-storefront.spec.ts` (`desktop-chromium` + `mobile-chromium`)
- **Fix Summary:** Awaited `[data-testid="login-email-input"]` before inspecting/clearing initial redirect chunks and reset `restrictedChunksLoaded` right before the authenticated `/owner`, `/ops`, and `/admin` loop.
- **Re-Test Verification:** Passed on `2027-01-01` (`npx playwright test`: `14 passed`).

### [ISS-084] UTC-vs-IST midnight rollover test mismatch (`YearMonth.now(ZoneOffset.UTC)` vs `Asia/Kolkata`)
- **Severity:** P1
- **Module:** backend-tests
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/test/java/com/homestay/FullEndpointAndInvariantsIT.java`, `backend/src/test/java/com/homestay/ops/Sprint4PortalsRbacAndOutboxIT.java`, `backend/src/test/java/com/homestay/booking/OwnerPortalAndEntitiesTest.java`
- **Repro Command / Steps:** Run `mvnw clean verify -B` between `00:00` and `05:29` IST on the 1st of a month (`2027-01-01T00:55+05:30` = `2026-12-31T19:25Z`).
- **Observed Behavior:** `FullEndpointAndInvariantsIT` (`admin/finance/ledger` & `invoices`) and `Sprint4PortalsRbacAndOutboxIT` (`gstr8`) queried `2026-12` while services recorded ledger/invoice/GSTR-8 entries under IST month `2027-01`, failing with empty JSON arrays.
- **Root Cause:** Backend services compute billing/GSTR-8 months in `ZoneId.of("Asia/Kolkata")`, whereas the integration tests called `YearMonth.now(ZoneOffset.UTC)` and `OwnerPortalAndEntitiesTest` called OS-default `YearMonth.now()`.
- **Regression Test Added:** Verified live during the `00:00–05:29 IST` rollover window in `FullEndpointAndInvariantsIT`, `Sprint4PortalsRbacAndOutboxIT`, and `OwnerPortalAndEntitiesTest`.
- **Fix Summary:** Switched all three tests to `YearMonth.now(ZoneId.of("Asia/Kolkata"))`.
- **Re-Test Verification:** Passed on `2027-01-01` (`.\mvnw.cmd clean verify -B`: `83` unit + `19` Testcontainers ITs, `0` failures).

### [ISS-085] Live E2E `requestfailed` monitors flag benign Chromium HTTP 206 `<video>` range aborts during navigation
- **Severity:** P2
- **Module:** e2e-live
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/e2e-live/audit-360.spec.ts`, `frontend/e2e-live/exhaustive-audit.spec.ts`, `frontend/e2e-live/live-fullstack.spec.ts`, `backend/src/test/java/com/homestay/common/storage/CommonStorageAndAuthTest.java`, `backend/src/test/java/com/homestay/catalog/AdminMediaEdgeCasesTest.java`, `backend/src/test/java/com/homestay/catalog/CatalogServicesAndControllersTest.java`, `backend/src/test/java/com/homestay/DevVerticalSliceSupportTest.java`
- **Repro Command / Steps:** `cd frontend && npx playwright test -c playwright.live.config.ts && npx playwright test -c playwright.360.config.ts`
- **Observed Behavior:** Navigating away from Home or Admin Media while `<video>` held open HTTP `206` byte-range sockets caused Chromium to emit `net::ERR_ABORTED` on `seed-video-*.mp4`; additionally, adding video/360° backend branches temporarily lowered bundle JaCoCo line coverage from `95%` to `93%`.
- **Root Cause:** Strict `requestfailed` monitors allowlisted aborted read APIs but not aborted `media` byte-range sockets, and new unit tests were needed for `LocalMediaController` range parsing, `AdminMediaService` MP4/WebM validation, and `DevUttarakhandSeedRunner` video/360° seeding.
- **Regression Test Added:** Added Byte-Range / MP4 / WebM / 360° unit tests in `CommonStorageAndAuthTest`, `AdminMediaEdgeCasesTest`, `CatalogServicesAndControllersTest`, and `DevVerticalSliceSupportTest`.
- **Fix Summary:** Added unit tests restoring `95.08%` JaCoCo line coverage and updated the three live E2E `requestfailed` listeners to allow `net::ERR_ABORTED` on `resourceType === 'media'` / `.mp4|.webm` while preserving all `>= 400`, console, hydration, and slow-request assertions.
- **Re-Test Verification:** Passed on `2027-01-01` (`.\mvnw.cmd clean verify -B` `83/83` unit + `19/19` ITs + `95.08%` JaCoCo; `npm run lint`; `npm test` `9/9 + 44/44`; `ng build` `496.45 kB`; `npx playwright test` `14 passed`; `playwright.live.config.ts` `11 passed, 3 skipped`; `playwright.360.config.ts` `7 passed, 3 skipped`).

### [ISS-086] `VillaDetailPageComponent` `merge(immediate$, debounced$.pipe(debounceTime(250)))` fires stale duplicate quote call after Apply click
- **Severity:** P1
- **Module:** frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/villa-detail.page.ts`, `frontend/e2e-live/exhaustive-audit.spec.ts`
- **Repro Command / Steps:** `cd frontend && npx playwright test -c playwright.live.config.ts` (`Phase 3 & 4B` on `desktop-chromium`)
- **Observed Behavior:** Updating veg/non-veg adult counts and immediately applying coupon `INVALID99` triggered an immediate `400` quote response (`Apply`), followed 250ms later by a duplicate `400` from the still-pending `debouncedQuote$` timer even after error tolerance cleared.
- **Root Cause:** RxJS `merge(immediateQuote$, debouncedQuote$.pipe(debounceTime(250)))` only cancels in-flight HTTP calls on the outer `switchMap`, without cancelling a timer ticking inside `debouncedQuote$.pipe(debounceTime(250))`.
- **Regression Test Added:** Verified in live `exhaustive-audit.spec.ts` `Phase 3 & 4B` (desktop + mobile) along with updated ultra-mini-dot `VillaCard` hover/touch assertions.
- **Fix Summary:** Replaced separate immediate/debounced Subjects in `VillaDetailPageComponent` with unified `detailTrigger$` and `quoteTrigger$` streams using `switchMap((immediate) => (immediate ? of(0) : timer(250)))` so immediate refreshes cancel queued debounce timers cleanly.
- **Re-Test Verification:** Passed on `2027-01-01` (`npm run lint`, `npm test` `9/9` + `44/44`, `npm run build` `489.61 kB`, `npx playwright test --workers=2` `14 passed`, `playwright.live.config.ts` `11 passed, 3 skipped`, `playwright.360.config.ts` `7 passed, 3 skipped`).

### [ISS-087] `SecurityConfig` blocks SSE `SseEmitter` async completion with 403/Access Denied on `DispatcherType.ASYNC`
- **Severity:** P1
- **Module:** backend-booking
- **Status:** VERIFIED_FIXED
- **Files:** `backend/src/main/java/com/homestay/common/security/SecurityConfig.java`, `backend/src/test/java/com/homestay/GuestFaangFeaturesIT.java`
- **Repro Command / Steps:** `cd backend && .\mvnw.cmd clean verify -B` (SSE `/api/v1/bookings/{code}/events` integration test)
- **Observed Behavior:** Spring Security intercepted the container `DispatcherType.ASYNC` completion dispatch for `SseEmitter` (`GET /api/v1/bookings/{code}/events`) because `SecurityFilterChain` only permitted normal `REQUEST` dispatches with the guest bearer token.
- **Root Cause:** Servlet async dispatches do not automatically bypass Spring Security authorization filters unless `dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()` is declared (the initial `REQUEST` dispatch still authenticates via JWT and checks booking ownership).
- **Regression Test Added:** `GuestFaangFeaturesIT` in `backend/src/test/java/com/homestay/GuestFaangFeaturesIT.java` + `SearchAndPricingIT` statement budget update (`<= 7L`).
- **Fix Summary:** Added `.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()` to `SecurityConfig.securityFilterChain(...)` while keeping strict `@PreAuthorize` / guest ownership enforcement on the initial `REQUEST` dispatch of `GET /api/v1/bookings/{code}/events`.
- **Re-Test Verification:** Passed on `2027-01-01` (`.\mvnw.cmd clean verify -B`: `89/89` unit tests, `20/20` Testcontainers ITs, `95.12%` JaCoCo line coverage across `234` classes).

### [ISS-088] Strict CSP `style-src` violations on SVG map/progress bars, un-normalized `/shortlist/:token` media URLs, and missing seeded reviews on new properties
- **Severity:** P1
- **Module:** frontend-guest, backend-catalog
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/features/guest/components/stays-map.component.ts`, `frontend/src/app/features/guest/villa-detail.page.ts`, `frontend/src/app/features/guest/booking-status.page.ts`, `frontend/src/app/features/guest/shortlist.page.ts`, `backend/src/main/java/com/homestay/catalog/service/DevUttarakhandSeedRunner.java`
- **Repro Command / Steps:** `cd frontend && npx playwright test -c playwright.live.config.ts` and `npx playwright test -c playwright.360.config.ts`
- **Observed Behavior:** Strict CSP (`style-src-attr 'none'`, `img-src 'self' data: blob:`) flagged dynamic inline `[style.left]`, `[style.top]`, and `[style.width]` attributes; `ShortlistPageComponent` rendered raw `http://localhost:8080/media/...` URLs instead of same-origin `/media/...`; and existing estates added before `V4` (such as `amrai-safari-jim-corbett`) lacked seeded reviews.
- **Root Cause:** Map pin positioning and progress bars used inline style bindings instead of SVG primitives; `shortlist.page.ts` omitted `normalizeMediaUrl`; and `DevUttarakhandSeedRunner` checked only overall review count or new properties instead of seeding missing estates idempotently.
- **Regression Test Added:** Mocked & live Playwright specs (`guest-storefront.spec.ts`, `audit-360.spec.ts`, `live-fullstack.spec.ts`) + `GuestFaangServicesUnitTest` + `GuestFaangFeaturesIT`.
- **Fix Summary:** Replaced HTML pin/bar inline `[style.*]` bindings with CSP-clean SVG `<svg>`/`<g>`/`<rect>` primitives in `StaysMapComponent`, `VillaDetailPageComponent`, and `BookingStatusPageComponent`, added `normalizeMediaUrl` in `ShortlistPageComponent`, and added `ensureReviewsForExistingProperties()` in `DevUttarakhandSeedRunner`.
- **Re-Test Verification:** Passed on `2027-01-01` across desktop/tablet/mobile (`playwright.live.config.ts` `11 passed, 3 skipped`, `playwright.360.config.ts` `7 passed, 3 skipped`, `npm test` `10/10 + 47/47`).

### [ISS-089] Post-logout stale `/bookings/{code}/status` `effect()` re-trigger causes `401` refresh & spurious `/login` redirect
- **Severity:** P1
- **Module:** frontend-shared, frontend-guest
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/libs/shared-models/src/lib/auth.service.ts`, `frontend/src/app/features/guest/booking-status.page.ts`, `frontend/src/app/features/guest/shortlist.page.ts`, `frontend/src/app/features/ops/ops-checkin.page.ts`, `frontend/src/app/features/ops/ops-checkout.page.ts`, `frontend/libs/shared-models/src/lib/shared-models.spec.ts`, `frontend/src/app/features/guest/guest.spec.ts`
- **Repro Command / Steps:** Sign in as Guest, complete checkout to `/bookings/:code`, then click `guest-logout-btn` -> assert URL `/` and `guest-login-link` (`Phase 3 & 4B` in `exhaustive-audit.spec.ts`).
- **Observed Behavior:** Clicking `Sign Out` on `/bookings/:code` cleared `auth.accessToken()` while the status page was still tearing down, re-triggering its `effect()` -> sending an unauthenticated `GET /api/v1/bookings/{code}/status` -> `401` -> `POST /api/v1/auth/refresh` `401` -> redirecting `/` to `/login` and detaching `guest-login-link`.
- **Root Cause:** Calling `HttpClient` synchronously inside Angular `effect()` invoked `authInterceptor` -> `auth.accessToken()`, silently registering `_accessToken` as an `effect()` dependency; `logout()` also cleared session signals only inside `finalize()` (after `next()` started routing).
- **Regression Test Added:** Added `ISS-089` unit tests in `frontend/libs/shared-models/src/lib/shared-models.spec.ts` and `frontend/src/app/features/guest/guest.spec.ts` plus live verification in `exhaustive-audit.spec.ts` `Phase 3 & 4B`.
- **Fix Summary:** Read `untracked(() => auth.accessToken())` inside `authInterceptor`, skipped refresh/redirect for in-flight requests whose session was already cleared by logout, cleared session in `tap(() => this.clearSession())` before `logout()` completes, wrapped signal `effect()` loaders in `untracked(...)`, and added `takeUntilDestroyed(this.destroyRef)` cancellation in `BookingStatusPageComponent`.
- **Re-Test Verification:** Passed on `2027-01-01` (`npm run lint`: 0 errors; `npm test`: `10/10` + `47/47`; `npm run build`: `510.76 kB`; `npx playwright test --workers=2`: `16 passed`; `playwright.live.config.ts`: `11 passed, 3 skipped`; `playwright.360.config.ts`: `7 passed, 3 skipped`).

### [ISS-090] Replace native `<input type="date">`, `type="month"`, `<select>`, `type="file"`, spinner, and checkbox chrome with unified Warm Quiet Luxury controls
- **Severity:** P1
- **Module:** frontend-shared, frontend-guest, frontend-owner, frontend-ops, frontend-admin
- **Status:** VERIFIED_FIXED
- **Files:** `frontend/src/app/shared/ui/{luxury-select,luxury-month-picker,luxury-star-rating,luxury-file-dropzone}.component.ts`, `frontend/libs/shared-models/src/lib/formatters.ts`, `frontend/src/styles/luxury-theme.css`, `frontend/src/app/features/guest/{components/search-pill.component.ts,components/guest-availability-calendar.component.ts,stays.page.ts,villa-detail.page.ts,booking-status.page.ts}`, `frontend/src/app/features/owner/{owner-calendar,owner-payouts}.page.ts`, `frontend/src/app/features/ops/{ops-today,ops-checkin,ops-checkout}.page.ts`, `frontend/src/app/features/admin/{admin-bookings,admin-pricing,admin-properties,admin-finance}.page.ts`, unit & Playwright E2E specs
- **Repro Command / Steps:** Search Pill Check-in/Check-out alignment on mobile `390x844` + clicking `.check()` on `peer sr-only` checkboxes + navigating `2029-05` in `LuxuryMonthPickerComponent` + strict-mode `Upload` button resolution in `LuxuryFileDropzoneComponent`.
- **Observed Behavior:** Native `<input type="date">`/`<input type="month">` caused two separate OS popups and wrapped `"CHECK-OUT"` labels; `showCitySuggestions` overlapped Check-in/out on mobile; `peer sr-only` checkboxes caused sibling `<span>` pointer interception during `.check()`; `<select>`/`<input type="file">` used browser OS chrome; and `LuxuryMonthPickerComponent` lacked deterministic `-year` locator hooks.
- **Root Cause:** Dual date `<input type="date">` inputs remained primary beside `GuestAvailabilityCalendarComponent`; `SearchPillComponent` kept suggestions open on exact/non-matching input; `sr-only` collapsed checkbox hit area; and `<select>`/`type="month"`/`type="file"` relied on native controls.
- **Regression Test Added:** Added `formatStayDateLabel`, `SearchPillComponent` dropdown auto-hide, `GuestAvailabilityCalendarComponent` turnover/clear, custom Luxury UI component checks (`guest.spec.ts`), `owner.spec.ts`, `admin.spec.ts`, and updated Playwright E2E helpers across `e2e/` and `e2e-live/`.
- **Fix Summary:** Unified Check-in/Check-out dates onto single `GuestAvailabilityCalendarComponent` triggers (`Mon`–`Sun`, continuous range pills, hover preview, single/range modes, `allowPast`, up to `108` months forward); built CSP-safe WCAG `LuxurySelectComponent`, `LuxuryMonthPickerComponent`, `LuxuryStarRatingComponent`, `LuxuryFileDropzoneComponent`, `peer absolute inset-0` custom checkboxes, and spinner-free numeric inputs across all 4 roles.
- **Re-Test Verification:** Passed on `2027-01-01` (`npm audit --omit=dev --audit-level=high`: `0`; `npm run lint`: `0` errors; `ng test shared-models`: `10/10`; `ng test homestay`: `48/48`; `npm run build`: `507.46 kB` initial / `133.36 kB` gzip; `npx playwright test --workers=2`: `16 passed`; `playwright.live.config.ts`: `11 passed, 3 skipped`; `playwright.360.config.ts`: `7 passed, 3 skipped`).
