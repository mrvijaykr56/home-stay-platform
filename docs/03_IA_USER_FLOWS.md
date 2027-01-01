# Document 3: Information Architecture (IA) & Critical User Flows

## 3.1 Unified Application Sitemap (`http://localhost:4200`)

### 1. Public Guest Storefront & Shared Auth (SSR on SEO routes; CSR on interactive checkout/auth)
- `/` Home (SSR): Auto-playing ambient hero showcase, glassmorphic search bar, curated destinations, trending villas with hover/toggle video previews & 360° tour badges, trust badges, WhatsApp Concierge.
- `/stays/{city}` Destination SEO Page (SSR): Filter sidebar/sheet, interactive Uttarakhand geo-bounds map (`minLat`/`maxLat`/`minLng`/`maxLng`) with bidirectional price pins, dual-month date picker, villa cards with hover prefetch & computed stay totals.
- `/villa/{slug}` Property Detail Page (PDP, SSR): Asymmetric 5-photo bento gallery + interactive Video Tour & 360° Panoramic Tour modes, full-screen media lightbox, live Leaf-Unit availability calendar (`/availability-calendar`), verified guest reviews & category sub-scores, group shortlist voting CTA, Entire Villa vs. Room toggle, `meal_plans` selector, coupon input, sticky booking widget, house rules.
- `/shortlist/{token}` (CSR): Collaborative family & group shortlist board with shareable link, WhatsApp invite CTA, and per-property upvoting.
- `/checkout/{holdId}` (CSR): Guest OTP sign-in, itemized GST & deposit summary, Razorpay checkout trigger.
- `/bookings/{code}` (CSR): Real-time SSE confirmation stream (`/events`, with 2-second polling fallback), sequential GST invoice PDF download, Pre-arrival KYC ID upload, post-stay verified review submission (`COMPLETED` bookings only).
- `/login` (CSR): Dedicated Guest passwordless Mobile OTP login (`GUEST` -> `returnUrl` or `/`).
- `/partner/login` (CSR, lazy): Homeowner, Caretaker & Admin portal login (Email/Password for Owner & Admin; Mobile OTP tab for Caretaker) with server-side role auto-routing (`ADMIN` -> `/admin`, `OWNER` -> `/owner`, `CARETAKER` -> `/ops`).
- `/unauthorized` (CSR): 403 Forbidden page when accessing a portal above current account permissions.

### 2. Homeowner Portal (`/owner/*` — Lazy-Loaded Client Portal)
- `/owner/dashboard` Live occupancy %, MTD/YTD revenue, upcoming check-ins.
- `/owner/calendar` Interactive color-coded monthly grid + "Block Personal Dates" drawer.
- `/owner/payouts` Monthly immutable ledger breakdown + downloadable CSV/PDF statement.

### 3. Caretaker PWA (`/ops/*` — Lazy-Loaded Mobile-First PWA)
- `/ops/today` Offline-cached daily roster (`/api/v1/ops/today` via `ngsw-config.json`): Arrivals, Departures, Meal headcounts (Veg/Non-Veg/Jain/Kids).
- `/ops/checkin/{bookingCode}` Inspect pre-signed KYC IDs, collect missing IDs, mark `CHECKED_IN`.
- `/ops/checkout/{bookingCode}` Room/pool turnover checklist, damage report + queued photo upload, mark `COMPLETED`.

### 4. Super Admin Console (`/admin/*` — Lazy-Loaded Client Console)
- `/admin/properties` Onboarding wizard, Parent/Child `units`, `property_media` uploader (`IMAGE` / `PANORAMA_360` / `VIDEO` via R2), `meal_plans`, `coupons`.
- `/admin/pricing` Weekday/weekend unit rates overview, `pricing_overrides` (festivals/long weekends), `tax_rules`.
- `/admin/bookings` Unified reservations table, Manual WhatsApp Booking + Razorpay Payment Link creator, Cancellation/Refund workflow.
- `/admin/finance` Immutable `payout_ledger`, settlement marking, sequential `invoices`, monthly GSTR-8 export.

## 3.2 Critical Flow: Zero-Double-Booking Checkout & Transactional Outbox
1. Guest clicks **Proceed to Pay** → frontend disables button and sends `POST /api/v1/bookings/hold` with a client-generated `Idempotency-Key`.
2. Backend resolves target physical `ROOM` IDs (for `ENTIRE_VILLA`, all child rooms), sorts them by `unit_id ASC`, checks PostgreSQL availability, and acquires Redis locks (`lock:unit:{roomId}:{dates}`, TTL = 10 min for `DIRECT`, 60–360 min for `WHATSAPP`).
3. Backend inserts `bookings` row (`status = PENDING`, `expires_at = NOW + TTL`) and creates a Razorpay Order (or Payment Link for `WHATSAPP`).
4. Guest completes UPI/Card payment on Razorpay.
5. **Real-Time SSE & Redirect Polling Fallback:** Guest lands on `/bookings/{code}`. The UI subscribes to `/api/v1/bookings/{code}/events` (SSE) while keeping 2-second `/status` polling active as a low-connectivity fallback until the webhook confirms payment.
6. **Webhook & Outbox (Single ACID Transaction):** Razorpay sends `payment.captured` webhook → Backend verifies HMAC-SHA256 signature → inside one PostgreSQL `@Transactional` block:
   - Locks booking row (`SELECT ... FOR UPDATE`) and verifies idempotency (`razorpay_payment_id`).
   - Updates booking status to `CONFIRMED`.
   - Inserts `availability_blocks` rows for all resolved physical `ROOM` units with `daterange(check_in, check_out, '[)')`.
   - Allocates sequential FY invoice number in `invoices`.
   - Appends immutable entry to `payout_ledger`.
   - Inserts `BookingConfirmed` event into `outbox_events` (**eliminates RabbitMQ dual-write bugs**).
7. Releases Redis lock.
8. **Async Relay:** Background Outbox Poller relays unprocessed `outbox_events` to RabbitMQ → workers render the GST invoice PDF to R2 and dispatch WhatsApp + Email confirmations.
9. **Expiry Sweeper:** Scheduled job runs every 2 minutes to transition unpaid `PENDING` bookings past `expires_at` to `EXPIRED`.
