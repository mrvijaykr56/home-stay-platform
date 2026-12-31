# Full-Stack Bug-Hunt, API-Sync & UX-Polish Audit Report

**Status:** `CLEAN_SWEEP_VERIFIED_COMPLETE`  
**Scope:** Spring Boot 4.2 backend (`backend/`), `@homestay/shared-models` (`frontend/libs/shared-models`), Guest Storefront SSR (`www`), Admin Console (`admin`), Homeowner Portal (`owner`), Caretaker PWA (`ops`), Live Stack Playwright E2E (`frontend/e2e/` + `frontend/e2e-live/`)  
**Loop 1 Verified (`2026-12-31`):** `ISS-027`, `ISS-028`, `ISS-029` `VERIFIED_FIXED` (`.\mvnw.cmd clean verify`: `67/67` unit tests, `10/10` Testcontainers ITs, `4365/4587` = `95.16%` merged JaCoCo line coverage).  
**Loop 2 Verified (`2026-12-31`):** `ISS-030`–`ISS-035` `VERIFIED_FIXED` (`npm run lint`, `npm run build` 5/5 projects, `npm test` 20/20 Vitest at Loop 2 sign-off).  
**Loop 3 Verified (`2026-12-31`):** `ISS-036`–`ISS-038` `VERIFIED_FIXED` (`npm run lint`, `ng build www` `439.76 kB`, `ng test www` 8/8 Vitest).  
**Loop 4 Verified (`2026-12-31`):** `ISS-039`–`ISS-042` `VERIFIED_FIXED` (`npm run lint` TS+HTML, `npm run build` 5/5 < 500 kB zero warnings, `npm test` 26/26 Vitest, `npx playwright test` 12/12).  
**Loop 5 Verified (`2026-12-31`):** `ISS-043`–`ISS-046` `VERIFIED_FIXED` (`.\mvnw.cmd clean verify`: `68/68` unit + `10/10` Testcontainers ITs + `4373/4596` = `95.15%` merged JaCoCo; live full-stack `npx playwright test -c playwright.live.config.ts` `2/2` Desktop + Mobile; final `npm run lint`, `npm run build` 5/5 within budgets, `npm test` `28/28` Vitest, mocked `npx playwright test` `12/12`).

---

## Executive Summary of Findings

Even with all unit, integration, and mocked E2E checks passing, full-stack inspection across Pillars 1–3 surfaced **26 concrete API-sync, error-contract, auth-resilience, timezone/currency precision, N+1 query, SSR/UX, and live-E2E gaps**.

| Priority | Category | Key Risk if Unfixed |
| --- | --- | --- |
| **P0** | Auth, Error Contract & DTO Parity | Expired 15m JWT drops parallel requests without single-flight refresh; `ProblemDetail`/`Retry-After`/field errors unstandardized; `MealPlan`/`Booking`/`PublicPropertyDetail` TypeScript DTO drift |
| **P0** | Timezone Dates, Currency & Live E2E | UTC `.toISOString()` date shifts in IST (`+05:30`); JS float addition on BigDecimal payouts; Playwright runs only against mocked routes, not the booted Spring Boot + Docker stack |
| **P1** | Request Races, N+1 SQL & UX Friction | Missing `switchMap`/debounce on search & quotes; per-unit override N+1 SQL loops; `window.confirm`/`window.prompt` dialogs; missing portal features (Pricing Overrides, invoice PDF button, calendar alignment, skeleton shimmers, holds/policies UX) |
| **P2** | Build Budgets, HTML Lint & PWA Manifest | `eslint` skips `.html` templates; `admin`/`owner`/`ops` initial bundles exceed `500 kB`; `ops/public/manifest.webmanifest` has `"icons": []` |

---

## Prioritized Findings Matrix

### Pillar 1 — Frontend ↔ Backend Communication, Auth & Error Contracts

| ID | Sev | Area & File(s) | Verified Finding | Planned Fix |
| --- | --- | --- | --- | --- |
| `GAP-01` | **P0** | `frontend/libs/shared-models/src/lib/models.ts` vs Java DTOs (`MealPlanResponse`, `MealPlanUpsertRequest`, `OpsTodayResponse`, `BookingQuoteRequest`, `BookingHoldRequest`, `PublicPropertyDetailResponse`) | TS omits `jainAdultPrice` (`MealPlanDto` / `MealPlanUpsertRequest`), `jainAdults` (`MealHeadcountDto`, `BookingQuoteRequest`, `BookingHoldRequest`); `PublicPropertyDetailDto.media` expects `PropertyMediaDto` (`r2Key`) while backend returns `PublicPropertyMediaResponse` without `r2Key`; missing TS DTOs for `ActiveToggleRequest`, `PropertyPublishRequest`, `PropertyMediaUpdateRequest`, `SettleLedgerRequest`. | Synchronize `models.ts` 1:1 with all Java request/response `record` definitions and add `PublicPropertyMediaDto`. |
| `GAP-02` | **P0** | `OpsInspectionPhotoResponse.java`, `OpsController.java`, `OpsService.java` vs `ops-api.service.ts` | `OpsInspectionPhotoResponse` returns `{ bookingCode, objectKey, uploadedAt }`, while `OpsController` exposes `GET /api/v1/ops/inspection-photos/{id}/signed-url` expecting `UUID id`. | Include `UUID photoId` (and expose inspection photo IDs on `OpsBookingDetailResponse` if needed) and wire TS DTO/UI cleanly. |
| `GAP-03` | **P0** | `frontend/libs/shared-models/src/lib/auth.service.ts`, `admin`/`owner`/`ops` `app.config.ts` | `authInterceptor` attaches Bearer token only and has no single-flight `401` refresh queue (concurrent `401`s fail instead of sharing 1 `POST /api/v1/auth/refresh` call and replaying). Portal `app.config.ts` files lack `provideAppInitializer` session hydration on browser reload. | Implement single-flight `BehaviorSubject`/in-flight refresh gate inside `authInterceptor` (skipping `/api/v1/auth/*` and redirecting to `/login` only if refresh fails) + safe `isPlatformBrowser` app initializer. |
| `GAP-04` | **P0** | `backend/.../common/exception/GlobalExceptionHandler.java`, `SecurityConfig.java` vs Angular forms/interceptors | Backend returns custom `ApiErrorResponse` instead of RFC 7807 `ProblemDetail`; `RateLimitExceededException` omits `Retry-After` HTTP header; `SecurityConfig.corsConfigurationSource()` omits `exposedHeaders` (`Content-Disposition`, `Retry-After`). Frontend forms ignore `errors`/`fieldErrors` and portals use `window.confirm` / `window.prompt`. | Emit RFC 7807 `ProblemDetail` (retaining `code`, `fieldErrors`/`errors`, safe messages) + `Retry-After` header on `429`; expose `Content-Disposition, Retry-After` in CORS; add shared Angular `ProblemDetail` parser + inline field errors + non-blocking toast service, removing `window.confirm`/`prompt`. |
| `GAP-05` | **P0** | `www/*.page.ts`, `admin-api.service.ts`, `owner-api.service.ts`, `ops-api.service.ts` | Several services/pages import static `API_BASE_URL` instead of `AuthStateService.apiBaseUrl` (`API_BASE_URL_TOKEN`), and URL path params (`slug`, `code`, `kycId`) lack `encodeURIComponent(...)`. | Route every HTTP call through `auth.apiBaseUrl` and `encodeURIComponent(...)` all dynamic path parameters. |
| `GAP-06` | **P1** | `stays.page.ts`, `villa-detail.page.ts`, `admin-*.page.ts`, `owner-pages.ts` | Filter, date, and quote subscriptions do not debounce (`250–300ms`) or cancel in-flight superseded HTTP calls (`switchMap` / `AbortController` / RxJS `Subject` + `switchMap`). Also `villa-detail.page.ts` triggers duplicate `POST /api/v1/bookings/quote` during SSR + client hydration because Angular `HttpTransferCache` excludes `POST`. | Convert filter/quote pipelines to debounced `Subject -> switchMap` (dropping stale responses) and avoid duplicate hydration quote POST via state transfer / initial SSR guard. |
| `GAP-07` | **P0** | `villa-detail.page.ts`, `stays.page.ts`, `owner-pages.ts`, `admin-finance.page.ts`, `admin-onboarding.page.ts` | `.toISOString().slice(0, 10)` / `.toISOString().slice(0, 7)` shifts dates/months via UTC around midnight IST (`+05:30`); `stays.page.ts` `shiftDates(-2)` can push `checkIn` into the past causing `400 Bad Request`. | Add pure local-calendar `YYYY-MM-DD` / `YYYY-MM` date utilities in `@homestay/shared-models` and clamp `shiftDates(-2)` to `>= today`. |
| `GAP-08` | **P0** | `home`, `stays`, `villa-detail`, `checkout`, `booking-status`, `admin-*`, `owner-pages` | Raw `₹{{ amount }}` and floating-point template additions (`e.platformCommission + e.gstOnCommission`, `s.totalGrossTariff + s.totalMealRevenue`) risk IEEE-754 drift and miss `en-IN` grouping/2-decimal formatting. | Add shared `InrCurrencyPipe` / deterministic paise/fixed-2 helper using `Intl.NumberFormat('en-IN')` and replace template `+` arithmetic with decimal-safe helpers. |

---

### Pillar 2 — UX Polish, SSR/Hydration, Portal Parity & Backend Query Performance

| ID | Sev | Area & File(s) | Verified Finding | Planned Fix |
| --- | --- | --- | --- | --- |
| `GAP-09` | **P0** | `stays.page.ts`, `villa-detail.page.ts`, `checkout.page.ts`, `booking-status.page.ts` | Route params read once in `ngOnInit()` instead of reactive param/signal `effect()`, breaking client navigation between `/stays/nainital` ↔ `/stays/mussoorie`, `/villa/a` ↔ `/villa/b`, and `/checkout/{holdId}` deep-links. HTTP failures in `stays`/`villa-detail` are swallowed as `"No villas available"` / `"Villa not found."`. | Reactively watch `ActivatedRoute` params/queryParams + separate `loadError` banner with 1-click Retry from genuine empty states. |
| `GAP-10` | **P1** | `home.page.ts`, `stays.page.ts`, `villa-detail.page.ts` | `home.page.ts` hardcodes `"Lonavala"` JSON-LD/defaults & `"yourdomain.com"` / `"919999999999"` instead of live Uttarakhand destinations/config; `home`/`stays` lack amenity filter chips (`Private Pool`, `Pet-Friendly`, `Lawn`, `High-Speed WiFi`); `villa-detail` has `384px` vs `364px` bento misalignment, missing `NgOptimizedImage` `sizes` / dimensions, unreset `submitting` if router nav fails, static house rules instead of `d.property.policies`, missing `veg/nonVeg/jain` & `guestState` inputs, and missing mobile sticky `data-testid`. | Update destination showcase & JSON-LD to actual domain/city data; add debounced amenity filters, `NgOptimizedImage` explicit dimensions + `sizes` (CLS `< 0.05`), live `policies` display, meal preference (`veg`/`nonVeg`/`jain`) & `guestState` GST controls, and hold-expiry re-check modal. |
| `GAP-11` | **P1** | `admin-onboarding.page.ts`, `admin-bookings.page.ts`, `admin-finance.page.ts` | Missing UI coverage for implemented backend endpoints: Pricing Overrides tab (`AdminPricingOverrideController`), Meal Plan list/edit/toggle, Owner & Unit dropdowns, Property/Unit edit & active toggles, Media preview/reorder/delete; `admin-bookings` lacks property/status filters & caretaker list/unassign parity; `admin-finance` lacks invoice PDF download button & non-blocking Settle modal. | Expose Pricing Overrides CRUD, Meal Plan/Unit/Property edit & toggle controls, Media preview/order/primary toggles, Bookings filters, Caretaker list/unassign, and Invoice PDF download + inline modals. |
| `GAP-12` | **P1** | `owner-pages.ts`, `ops-pages.ts` | Missing skeleton shimmer loaders on `OwnerCalendar`, `OwnerPayouts`, `OpsToday`, `Admin*`; `OwnerCalendar` lacks visual Mon–Sun weekday alignment & 2-click date-range drawer; `admin-onboarding` multi-column forms crowd at `390x844`. | Add smooth skeleton loaders across all async views, aligned Mon–Sun calendar grid with range selection, responsive `390px` grid spacing, and inline loading spinners on all submit actions. |
| `GAP-13` | **P1** | Backend repositories & services (`PropertySearchService`, `PricingOverrideRepository`, `OpsService`, `AdminFinanceService`, `OwnerPortalService`) | `PropertySearchService.getPublishedDetail` executes per-unit `overrideRepository.findOverlappingOverrides(...)` inside a loop (N+1 SQL queries); check and batch `PricingOverrideRepository` (`unitId IN :unitIds`) and `OpsService`/`AdminFinanceService`/`OwnerPortalService` entity associations. | Add batch repository queries / `JOIN FETCH` where needed and add Hibernate query-count assertions / integration test verification so hot endpoints avoid N+1 SQL amplification. |
| `GAP-14` | **P2** | `frontend/package.json`, `frontend/eslint.config.mjs`, `frontend/angular.json`, `frontend/projects/ops/public/manifest.webmanifest` | `npm run lint` omits `projects/**/*.html` templates; `admin` (`503.06 kB`), `owner` (`556.87 kB`), `ops` (`535.37 kB`) exceed `500 kB` `initial` warning budget; `ops` `manifest.webmanifest` has `"icons": []`. | Include `projects/**/*.html` in `npm run lint`; trim/lazy-split heavy portal tabs/Material imports under `500 kB` (or verify chunking cleanly); add valid PNG/SVG PWA icons in `ops/public/icons/` referenced by `manifest.webmanifest`. |

---

### Pillar 3 — Live Stack & Playwright E2E Verification Gap

| ID | Sev | Area & File(s) | Verified Finding | Planned Fix |
| --- | --- | --- | --- | --- |
| `GAP-15` | **P0** | `frontend/e2e/*.spec.ts`, `frontend/playwright.config.ts` | Existing Playwright tests (`sprint1-smoke.spec.ts`, `sprint4-portals.spec.ts`) stub backend HTTP calls with `page.route(...)`, test minimal assertions, and do not catch hydration warnings (`NG0500+`), `pageerror`, broken `<img>` (`naturalWidth === 0`), unexpected `4xx`/`5xx`, CORS errors, `> 5s` slow requests, or `390x844` overflow across every visited route of the real full stack. | Retain fast unit/contract specs where appropriate and build a **Full-Stack Live Verification E2E Suite** booting Docker (`PG16 + Redis7 + RabbitMQ3`) + Spring Boot backend (`8080`, seeded Uttarakhand catalog + users + webhooks) + built Angular `www`/`admin`/`owner`/`ops` (`4000–4003`) with global strict failure listeners across Desktop (`1440x900`) and Mobile (`390x844`). |

---

## Autonomous Remediation Execution Plan (Loop Sequence)

Once approved, fixes will follow the mandatory cycle (**Log in `docs/ISSUE_LOG.md` → Write Failing Regression Test → Fix Cleanly → Re-Verify Full Stack → Atomic Commit → Next Cycle**):

1. **Loop 1 — Backend Error Contract, CORS, Inspection Photo ID & N+1 Query Batching (`GAP-02`, `GAP-04`, `GAP-13`)**
   - Standardize RFC 7807 `ProblemDetail` + `Retry-After` on `429` + CORS `exposedHeaders` (`Content-Disposition`, `Retry-After`).
   - Fix `OpsInspectionPhotoResponse` (`photoId`) and batch `PricingOverrideRepository` + N+1 query paths.
   - Verify with JUnit/MockMvc & Testcontainers SQL-count/contract tests (`.\mvnw.cmd clean verify`).
2. **Loop 2 — Shared Angular Contracts, Auth Refresh Queue, IST Dates, INR Precision & Global Toast/ProblemDetail UX (`GAP-01`, `GAP-03`, `GAP-04`, `GAP-05`, `GAP-07`, `GAP-08`)**
   - Sync `models.ts` 1:1 with backend records; implement single-flight `401` refresh queue + portal `provideAppInitializer`; add local `YYYY-MM-DD` / `YYYY-MM` date utils, `InrCurrencyPipe`, `ProblemDetail` field-error mapper, and non-blocking toast service.
   - Verify with Vitest (`npm test`) and TypeScript strict builds (`npm run build`).
3. **Loop 3 — Guest Storefront (`www`) SSR/Hydration, Reactivity, Quotes, Bento Gallery & Checkout Flow (`GAP-06`, `GAP-09`, `GAP-10`)**
   - Replace `ngOnInit` param reads with reactive effects; debounce + `switchMap` search/filter/quote requests; fix duplicate SSR quote POST, dynamic Uttarakhand destination showcase & JSON-LD, amenity chips, `NgOptimizedImage` dimensions/`sizes`, meal (`veg/nonVeg/jain`) & `guestState` selectors, house policies, and hold-expiry re-check modal.
4. **Loop 4 — Portal Completeness (`admin`, `owner`, `ops`), Modals, Skeletons, Budgets, HTML Lint & PWA Icons (`GAP-11`, `GAP-12`, `GAP-14`)**
   - Remove all `window.confirm`/`prompt` calls; expose Pricing Overrides, Property/Unit/Meal/Media edit & toggle UI, Caretaker list/unassign, Bookings filters, Invoice PDF button, aligned Mon–Sun Owner Calendar drawer, skeleton shimmers, HTML lint coverage, bundle optimization (<500 kB), and `ops` PWA icons.
5. **Loop 5 — Full Live Stack Playwright Verification & Clean Sweep (`GAP-15`)**
   - Boot live backend (`8080`) + Docker infra + built Angular apps (`4000–4003`); run full-journey E2E across Guest, Owner, Caretaker, and Admin on `1440x900` and `390x844` with strict zero-error/zero-hydration-warning/zero-broken-image/zero-overflow/zero-unexpected-4xx-5xx listeners.
   - Loop on any remaining failures until Exit Condition (`0` open P0/P1/P2, `0` contract/N+1/console/image issues, 100% passing Maven + Angular + Playwright suites) is verified in a clean sweep.

---

## Exit Gate Checklist

- [x] Loop 1 — Backend Error Contract (`ProblemDetail` + `Retry-After` + CORS `exposedHeaders`), Inspection Photo ID (`ISS-028`) & N+1 Override Query Batching (`ISS-029`)
- [x] Loop 2 — Shared DTO Parity (`ISS-030`), Single-Flight 401 Refresh (`ISS-031`), `ProblemDetail` + Toast (`ISS-032`), Runtime API URLs + Path Encoding (`ISS-033`), Local IST Dates (`ISS-034`) & INR Formatting (`ISS-035`)
- [x] Loop 3 — Storefront (`www`) SSR/Hydration Reactivity, Debounced `switchMap`, TransferState Quote Deduplication, Uttarakhand SEO, Bento Gallery Sizing & INR/IST (`ISS-036`–`ISS-038`)
- [x] Loop 4 — Portal Completeness (`admin`, `owner`, `ops`), Non-Blocking Modals, Mon–Sun Calendar Drawer, Skeleton Shimmers, `< 500 kB` Budgets, HTML Lint & PWA Icons (`ISS-039`–`ISS-042`)
- [x] Loop 5 — Live Full-Stack Boot Parity, Dynamic PDP Guest Capacity, Owner Calendar Auto-Month, Normalized Amenity Search & Unmocked Desktop/Mobile Playwright Sweep (`ISS-043`–`ISS-046`)
- [x] `0` open P0, P1, or P2 defects in `docs/ISSUE_LOG.md` (Verified Fixed: `46`, Escalated: `0`)
- [x] `0` frontend-backend DTO or error-contract mismatches
- [x] `0` N+1 query regressions on hot search/PDP endpoints (`SearchAndPricingIT`: `11L -> <=6L` SQL statements)
- [x] `.\mvnw.cmd clean verify` 100% green (`68/68` unit + `10/10` Testcontainers ITs + `95.15%` merged JaCoCo line coverage)
- [x] `npm run lint` (TS + HTML), `npm run build` (`5/5` within `< 500 kB` budgets), `npm test` (`28/28` Vitest), mocked `npx playwright test` (`12/12`) 100% green
- [x] Live full-stack Playwright E2E passes 100% (`2/2`) across `www`, `owner`, `ops`, `admin` on Desktop (`1440x900`) and Mobile (`390x844`) with zero console errors, hydration warnings, failed network calls, broken images, or horizontal overflow
