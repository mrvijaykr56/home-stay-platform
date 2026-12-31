---
trigger: glob
globs: "backend/**/*.java"
description: Spring Boot 4.2, Java 21, Modular Monolith, RBAC, Concurrency, Outbox, and Testcontainers standards
---

# Backend Engineering Rules (Spring Boot 4.2 / Java 21)

## Modularity & Layering
- Strictly respect module package boundaries: `catalog`, `pricing`, `booking`, `finance`, `ops`, `notification`.
- Organize each domain module into `{controller, service, repository, entity, enums, dto}` subpackages.
- Controllers must remain thin: validate incoming DTOs with `@Valid`, delegate to domain Services, and return explicit Response DTOs. Never expose JPA `@Entity` classes directly in controller responses.
- Use Java `record` types for immutable DTOs, domain events, pricing quotes, and ledger calculation outputs.

## Concurrency, Locking & Outbox
- **Leaf-Unit Resolution:** When booking an `ENTIRE_VILLA`, resolve all child `ROOM` IDs and sort them deterministically (`unit_id ASC`) before acquiring Redis locks or inserting `availability_blocks`.
- **Redis Locks:** Acquire distributed locks (`lock:unit:{roomId}:{checkIn}:{checkOut}`) with source-aware TTL (`10 min` for `DIRECT`; configurable `60–360 min` for `WHATSAPP`).
- **Idempotency:** `POST /api/v1/bookings/hold` must require and enforce an `Idempotency-Key` header.
- **Razorpay Webhooks:** Verify `X-Razorpay-Signature` (HMAC-SHA256) using constant-time comparison before parsing payload. Check `bookings.razorpay_payment_id` for idempotency; if already `CONFIRMED`, return `200 OK` immediately.
- **Single ACID Boundary:** Wrap booking confirmation + `availability_blocks` inserts + `payout_ledger` insert + sequential `invoices` allocation + `outbox_events` insert inside one `@Transactional` method.

## Security & Tenant Isolation
- Enforce `@PreAuthorize` on every non-public endpoint.
- Inject `principal.userId` directly into repository queries:
  - `OWNER`: `WHERE property.owner_id = :currentUserId`
  - `CARETAKER`: `WHERE property.id IN (SELECT property_id FROM property_caretakers WHERE caretaker_id = :currentUserId)`
- Rate-limit `/api/v1/auth/otp/send` via Redis (max 3 requests per phone number per 10 minutes).
- Serve Guest KYC documents exclusively via short-lived (5-minute) pre-signed URLs from the **private** Cloudflare R2 bucket.

## Testing Mandate
- Every domain Service requires JUnit 5 unit tests covering happy paths, rounding precision, and error boundaries.
- Every repository, booking lock, GIST exclusion constraint, webhook handler, and outbox flow requires `@SpringBootTest` + **Testcontainers (PostgreSQL 16 + Redis 7)**. Never mock PostgreSQL GIST constraints with H2.
