# Document 8: Sprint Backlog, QA Test Plan & Deployment Runbook

## 8.1 8-Week Phase 1 Sprint Plan (Antigravity Parallel Worktrees)
Lock Flyway schema migrations and shared TypeScript DTOs in `main` first, then branch parallel Backend and Frontend Git worktrees in Google Antigravity IDE.

### Sprint 1 (Weeks 1–2): Foundation, Schema & Catalog
- **Backend Worktree:** `infra/docker-compose.yml` (PostgreSQL 16, Redis 7, RabbitMQ), Spring Boot 4.2 modular monolith skeleton, Flyway `V1__init_schema.sql` (all 16 audited tables), JWT + Mobile OTP Auth (with Redis rate limiting), Admin CRUD for Properties, Parent/Child Units, Meal Plans, Coupons, and Public R2 Media.
- **Frontend Worktree:** Unified Angular 21/22 application on `http://localhost:4200` (Hybrid SSR Guest Storefront, lazy-loaded `/owner/*`, `/ops/*`, `/admin/*` portals, `libs/shared-models`, same-origin `proxy.conf.json`), Tailwind/Material design tokens, Admin Property Onboarding UI.

### Sprint 2 (Weeks 3–4): Search, Pricing Engine & SSR Storefront
- **Backend Worktree:** Leaf-Unit availability search query, Pricing Engine (weekday/weekend/`pricing_overrides`/extra guests/`meal_plans`/`coupons`), dynamic `tax_rules` quote API.
- **Frontend Worktree:** Guest Storefront SSR (`/` Home, `/stays/{city}` SEO page, `/villa/{slug}` PDP with 5-photo bento gallery, JSON-LD schema, sticky booking widget, and pre-filled WhatsApp Concierge).

### Sprint 3 (Weeks 5–6): Checkout, Razorpay, Outbox & GST Ledger
- **Backend Worktree:** Leaf-Unit Redis lock (`unit_id ASC`, source-aware TTL), `POST /bookings/hold` (`Idempotency-Key`), `POST /webhooks/razorpay` (HMAC + idempotent confirmation + `outbox_events`), GST ECO Section 9(5)/52 engine, append-only `payout_ledger`, sequential FY `invoices` PDF generator, `booking_refunds`.
- **Frontend Worktree:** Checkout page (countdown timer + double-click guard), `/bookings/{code}` polling confirmation screen, Private R2 Guest KYC uploader.

### Sprint 4 (Weeks 7–8): Portals, Ops Automation & Release Gate
- **Backend Worktree:** Homeowner Portal APIs (`/owner/blocks`, `/owner/payouts`), Caretaker `/ops/today` & 5-minute signed KYC URL APIs, Admin Manual `WHATSAPP` booking + Razorpay Payment Link + GSTR-8 export, Outbox poller → RabbitMQ → WhatsApp/Email workers.
- **Frontend Worktree:** Homeowner Calendar/Payouts SPA, Caretaker offline-ready PWA, Admin unified calendar & finance console, full Playwright E2E suite.

## 8.2 Mandatory QA Verification Suite
1. **Concurrency Hold Race:** 2 simultaneous `POST /bookings/hold` for the same room/dates → 1 returns `201`, 1 returns `409`.
2. **Leaf-Unit Parent-Child Independence:** Book `ROOM 1` → `ROOM 2` remains bookable on identical dates, while `ENTIRE_VILLA` is blocked.
3. **Same-Day Turnover:** Confirm `[Oct 10, Oct 12)` and `[Oct 12, Oct 14)` on the same room → both succeed.
4. **Webhook Replay & Tampering:** Replay `payment.captured` 3× → exactly 1 `CONFIRMED` booking, 1 `payout_ledger`, 1 `invoices`, 1 `outbox_events`; tampered signature → `401`.
5. **GST ECO & Deposit Math:** Verify Section 9(5) vs Section 52 (`0.5% TCS`) using `tax_rules` slabs + `0.00` GST on refundable deposit.
6. **RBAC / IDOR Isolation:** Owner A targeting Owner B returns `403`; Guest targeting `/ops` or `/admin` returns `403`.
7. **Frontend SSR & Mobile E2E:** Zero hydration errors, valid `LodgingBusiness` JSON-LD, zero horizontal overflow on 390x844, double-click checkout sends only 1 request.

## 8.3 Deployment & Rollback Runbook
- **Environments:** `dev` (local Docker Compose), `staging` (mirrors prod using Razorpay Test Mode), `prod` (AWS ECS / hardened Ubuntu VPS + Managed PostgreSQL + Managed Redis + Cloudflare R2).
- **CI/CD Pipeline:** On merge to `main` → `mvn clean verify` (Testcontainers Postgres + Redis) → `npm run lint && npm run build && npm run test` → Playwright smoke suite → build & tag Docker images with Git SHA → run Flyway migrations → zero-downtime rolling deploy.
- **Backups:** Automated daily PostgreSQL snapshots + 7-day Point-in-Time Recovery (PITR).
- **Rollback:** Redeploy previous Git SHA Docker image tag (expand-and-contract Flyway migrations guarantee backward schema compatibility).
