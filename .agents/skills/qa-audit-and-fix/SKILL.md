---
name: qa-audit-and-fix
description: Systematically audits implemented backend and frontend modules for concurrency, leaf-unit blocking, security/IDOR, GST math, outbox integrity, and UX defects; logs findings to docs/ISSUE_LOG.md, writes failing regression tests, fixes root causes, and re-verifies.
---

# QA Audit & Regression Fix Skill

## When to Invoke
- Immediately after implementing any work item in `.agents/workflows/build-test-fix-loop.md`.
- Whenever `mvn clean verify`, `ng build`, or Playwright E2E fails.
- Before marking any Sprint or the Final Release Gate complete in `docs/APP_COMPLETION_TRACKER.md`.

## Mandatory Adversarial Audit Checklist

### 1. Concurrency & Leaf-Unit Inventory
- **Simultaneous Hold Race:** Fire 2 concurrent `POST /api/v1/bookings/hold` requests for the same room and overlapping dates → assert exactly 1 returns `201 Created` and 1 returns `409 Conflict`.
- **Leaf-Unit Parent-Child Independence:** Book `ROOM 1` on `[Oct 10, Oct 12)` → assert:
  - `ROOM 2` remains bookable on `[Oct 10, Oct 12)` with zero GIST collision.
  - `ENTIRE_VILLA` is excluded from search and rejected with `409 Conflict` on hold/confirm.
- **Entire-Villa Deadlock Resistance:** Fire concurrent `ENTIRE_VILLA` and `ROOM 2` bookings → verify deterministic `unit_id ASC` locking prevents PostgreSQL deadlocks.
- **Same-Day Turnover:** Confirm Booking A `[Oct 10, Oct 12)` and Booking B `[Oct 12, Oct 14)` on the same room → assert both succeed.
- **Source-Aware TTL:** Verify `DIRECT` hold expires after 10 minutes while `WHATSAPP` Admin hold respects configured TTL (60–360 minutes).

### 2. Payments, Outbox & GST Financial Integrity
- **Webhook Idempotency:** Replay the identical Razorpay `payment.captured` webhook 3 times → assert exactly 1 `CONFIRMED` booking, 1 `payout_ledger` row, 1 `invoices` row, and 1 `outbox_events` row.
- **Webhook Signature Tampering:** Modify 1 byte of `X-Razorpay-Signature` → assert `401 Unauthorized` and zero DB mutations.
- **GST ECO Branching:** Verify Section 9(5) unregistered owner vs Section 52 registered owner (`0.5% TCS`) calculations using `tax_rules` slabs and `BigDecimal` scale-2 `HALF_UP` precision. Confirm refundable security deposit has `0.00` GST.
- **Append-Only Ledger:** Trigger a cancellation/refund → assert original `BOOKING` row in `payout_ledger` is untouched and a new `REFUND_ADJUSTMENT` row is appended alongside `booking_refunds`.

### 3. Security, RBAC & IDOR Probes
- Authenticate as `OWNER A` and request `OWNER B`'s `/api/v1/owner/payouts` and `/api/v1/owner/blocks` → assert `403 Forbidden`.
- Authenticate as `CARETAKER 1` and access unassigned property check-ins → assert `403 Forbidden`.
- Authenticate as `GUEST` and call `/api/v1/ops/today` or `/api/v1/admin/bookings/manual` → assert `403 Forbidden`.
- Verify `/api/v1/auth/otp/send` blocks the 4th request within 10 minutes (`429 Too Many Requests`).
- Verify Guest KYC files reside in the private R2 bucket and return short-lived signed URLs only to authorized roles.

### 4. Frontend SSR, PWA & UX
- Confirm Angular SSR build (`ng build`) runs with zero `window is not defined` or hydration mismatch warnings.
- Verify `/stays/{city}` and `/villa/{slug}` SSR HTML contains valid `LodgingBusiness` JSON-LD.
- Verify mobile viewport (`390x844`) has zero horizontal scroll overflow and sticky Reserve/WhatsApp CTAs work.
- Double-click **Proceed to Pay** rapidly → verify only 1 network call with an `Idempotency-Key` is dispatched.
- Verify `/bookings/{code}` handles a `PENDING` status after redirect by polling cleanly.

## Strict Fix Protocol
1. Never silence a failing test, skip a Testcontainer check, or weaken a PostgreSQL constraint.
2. Log the defect in `docs/ISSUE_LOG.md` BEFORE editing production code.
3. Write or update an automated test that fails BEFORE your fix and passes AFTER your fix.
4. Re-run the full verification suite and update `docs/ISSUE_LOG.md` to `VERIFIED_FIXED` with date and proof.
