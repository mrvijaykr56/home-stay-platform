# Document 5: System Architecture & High-Level Design (HLD)

## 5.1 Architectural Pattern
**Modular Monolith Backend + 4-Surface SSR/PWA Frontend.** Keeping catalog, pricing, inventory locks, GST invoicing, and payout ledgers within a single PostgreSQL ACID transactional boundary eliminates distributed consistency bugs in Phase 1 while maintaining clean module interfaces for future extraction.

## 5.2 Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Guest Storefront (SEO)** | Angular 21/22 (SSR) + Tailwind CSS | Fast crawlable HTML for destination/villa SEO, `LodgingBusiness` JSON-LD, zoneless mobile performance. |
| **Portals (`owner`, `ops`, `admin`)** | Angular 21/22 (SPA / PWA) + Angular Material | Shared TypeScript DTOs, offline Service Worker caching for Caretakers in low-network hill stations. |
| **Core Backend (PMS)** | Spring Boot 4.2 (Java 21+) | Mature `@Transactional` guarantees, Spring Security RBAC, native OpenTelemetry, strong typing (`BigDecimal`). |
| **Primary Database** | PostgreSQL 16/17 + Flyway | `EXCLUDE USING gist` prevents overlapping stays at DB level; `JSONB` for amenities/policies; transactional outbox. |
| **Cache, Locks & Rate Limit** | Redis 7+ | Distributed checkout locks, OTP TTLs, OTP rate limits, hot availability search cache. |
| **Async Messaging** | RabbitMQ (fed by Transactional Outbox) | Decouples PDF GST invoice rendering and WhatsApp/Email dispatch without dual-write risk. |
| **Media & Edge** | Cloudflare WAF/CDN + Cloudflare R2 | Zero-egress villa image delivery (Public R2 bucket) + isolated **Private R2 bucket** for Guest KYC IDs. |

## 5.3 Backend Modular Monolith Boundaries
1. `catalog`: Properties, parent-child `units`, `property_media` (public R2), `meal_plans`, `coupons`, SEO slugs.
2. `pricing`: Weekday/weekend rates, `pricing_overrides`, extra-guest slabs, coupon validation, live quote builder.
3. `booking`: Leaf-unit resolver, Redis locks (`unit_id ASC`), hold lifecycle, Razorpay adapter (Orders + Payment Links + Webhooks), `availability_blocks`, `booking_refunds`.
4. `finance`: `tax_rules` loader, GST ECO Section 9(5) / Section 52 TCS engine, append-only `payout_ledger`, sequential FY `invoices` PDF generator, GSTR-8 exporter.
5. `ops`: Caretaker daily rosters (`/ops/today`), `guest_kyc` upload & 5-minute pre-signed private R2 URLs, checkout checklists.
6. `notification`: Outbox poller → RabbitMQ publisher → WhatsApp Cloud API & transactional Email consumers.

## 5.4 Third-Party Integration Adapters
All external vendors sit behind Java interfaces so providers can be swapped without touching business logic:
- `PaymentGatewayAdapter` → Razorpay Standard Checkout & Payment Links (Phase 1); Razorpay Route split settlements (Phase 2).
- `MessagingAdapter` → Meta WhatsApp Cloud API (or Interakt/Gupshup) + AWS SES/Resend.
- `ObjectStorageAdapter` → Cloudflare R2 (separate `publicMediaBucket` and `privateKycBucket` clients).
- `ChannelManagerAdapter` → Placeholder interface in Phase 1 (iCal export); Channex / AxisRooms / STAAH in Phase 2.
