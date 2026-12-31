# Homestay Platform — Master Agentic Rules

## 1. Source of Truth
- Always consult `docs/01_BRD.md` through `docs/08_BACKLOG_QA_RUNBOOK.md` before designing, implementing, or modifying any feature.
- Track overall project progress in `docs/APP_COMPLETION_TRACKER.md` and log every discovered defect in `docs/ISSUE_LOG.md`.
- Never invent undocumented business rules. If a specification conflict or gap exists, log it in `docs/ISSUE_LOG.md` and flag it before proceeding.

## 2. Architecture & Tech Stack
- **Backend (`backend/`):** Spring Boot 4.2, Java 21+, Modular Monolith (`catalog`, `pricing`, `booking`, `finance`, `ops`, `notification`).
- **Frontend (`frontend/`):** Angular 21/22 single unified application on port `4200` (`/` SSR Guest Storefront; lazy-loaded client-rendered `/owner/*`, `/ops/*`, `/admin/*` portals + Caretaker PWA), Tailwind CSS / Angular Material.
- **Data & Infra:** PostgreSQL 16/17 (Flyway migrations only), Redis 7+ (distributed locks, OTPs, caching, rate limiting), RabbitMQ (async notifications/PDFs via Transactional Outbox), Cloudflare R2 (public villa media bucket + private KYC bucket).

## 3. Non-Negotiable Engineering Invariants
1. **Leaf-Unit Inventory Blocking:** Only physical `ROOM` units are written to `availability_blocks`. Booking an `ENTIRE_VILLA` must atomically lock and insert blocks for **all child `ROOM` units**, sorted by `unit_id ASC` to prevent deadlocks.
2. **Half-Open Date Ranges:** Always construct stay ranges as `daterange(check_in, check_out, '[)')` (inclusive check-in, exclusive check-out) so checkout day equals next check-in day without conflict.
3. **Zero Dual-Write Failures (Transactional Outbox):** Never publish directly to RabbitMQ inside an HTTP request handler. Insert an `outbox_events` row inside the exact same PostgreSQL `@Transactional` boundary as the booking state change.
4. **Source-Aware Hold TTL:** Checkout locks and `bookings.expires_at` must be source-aware (`10 minutes` for `DIRECT` web checkout; configurable `60–360 minutes` for `WHATSAPP` Admin payment links).
5. **Append-Only Financials:** `payout_ledger` is strictly immutable. Never `UPDATE` or `DELETE` historical ledger rows; cancellations/refunds must append a compensating `REFUND_ADJUSTMENT` row.
6. **Dynamic Tax Slabs:** Never hardcode Indian GST percentages in application code. Load active slabs from the `tax_rules` table and track refundable security deposits as a separate non-taxable liability.
7. **Server-Side Tenant Isolation:** Every `OWNER` and `CARETAKER` query must enforce ownership/assignment at the Spring Security / repository layer—never rely on frontend filtering alone.
8. **Zero Hardcoded Secrets:** Use environment variables or secrets vault for DB credentials, JWT signing keys, Razorpay secrets, Cloudflare R2 keys, and WhatsApp tokens.

## 4. Definition of Done (Mandatory Verification Gate)
No task or sprint item may be marked `[x]` in `docs/APP_COMPLETION_TRACKER.md` until:
1. Code compiles cleanly with zero errors (`mvn test-compile` / `ng build`).
2. All unit, integration (Testcontainers PostgreSQL 16 + Redis 7), and Playwright E2E tests pass.
3. Adversarial QA audit (`.agents/skills/qa-audit-and-fix/SKILL.md`) has been executed for the module.
4. Every discovered bug is logged in `docs/ISSUE_LOG.md`, reproduced with a failing regression test, fixed at the root cause, and marked `VERIFIED_FIXED`.
5. Zero P0 (Blocker) or P1 (Critical) issues remain open for that module.
