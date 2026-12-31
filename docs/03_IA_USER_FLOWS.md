# Document 3: Information Architecture (IA) & Critical User Flows

## 3.1 Four-Surface Sitemap

### 1. Guest Storefront (`www.yourdomain.com` — Angular SSR)
- `/` Home: Hero search bar, curated destinations, trending villas, trust badges, WhatsApp Concierge.
- `/stays/{city}` Destination SEO Page: Filter sidebar/sheet, map toggle, villa cards with computed stay totals.
- `/villa/{slug}` Property Detail Page (PDP): 5-photo bento gallery, amenities, Entire Villa vs. Room toggle, `meal_plans` selector, coupon input, sticky booking widget, Google Maps embed, house rules.
- `/checkout/{holdId}` Guest contact form, itemized GST & deposit summary, Razorpay checkout trigger.
- `/bookings/{code}` Payment status confirmation (with webhook polling), sequential GST invoice PDF download, Pre-arrival KYC ID upload.

### 2. Homeowner Portal (`owner.yourdomain.com` — Angular SPA)
- `/login` Email/Password (+ optional 2FA).
- `/dashboard` Live occupancy %, MTD/YTD revenue, upcoming check-ins.
- `/calendar` Interactive color-coded monthly grid + "Block Personal Dates" modal.
- `/payouts` Monthly immutable ledger breakdown + downloadable CSV/PDF statement.

### 3. Caretaker PWA (`ops.yourdomain.com` — Mobile-First Angular PWA)
- `/login` Passwordless Mobile OTP login.
- `/today` Offline-cached daily roster: Arrivals, Departures, Meal headcounts (Veg/Non-Veg/Jain/Kids).
- `/checkin/{bookingCode}` Inspect pre-signed KYC IDs, collect missing IDs, mark `CHECKED_IN`.
- `/checkout/{bookingCode}` Room/pool turnover checklist, damage report + queued photo upload, mark `COMPLETED`.

### 4. Super Admin Console (`admin.yourdomain.com` — Angular SPA)
- `/properties` Onboarding wizard, Parent/Child `units`, `property_media` uploader (R2), `meal_plans`, `coupons`.
- `/pricing` Weekday/weekend base rates, `pricing_overrides` (festivals/long weekends), `tax_rules`.
- `/bookings` Unified calendar grid, Manual WhatsApp Booking + Razorpay Payment Link creator, Cancellation/Refund workflow.
- `/finance` Immutable `payout_ledger`, settlement marking, sequential `invoices`, monthly GSTR-8 export.

## 3.2 Critical Flow: Zero-Double-Booking Checkout & Transactional Outbox
1. Guest clicks **Proceed to Pay** → frontend disables button and sends `POST /api/v1/bookings/hold` with a client-generated `Idempotency-Key`.
2. Backend resolves target physical `ROOM` IDs (for `ENTIRE_VILLA`, all child rooms), sorts them by `unit_id ASC`, checks PostgreSQL availability, and acquires Redis locks (`lock:unit:{roomId}:{dates}`, TTL = 10 min for `DIRECT`, 60–360 min for `WHATSAPP`).
3. Backend inserts `bookings` row (`status = PENDING`, `expires_at = NOW + TTL`) and creates a Razorpay Order (or Payment Link for `WHATSAPP`).
4. Guest completes UPI/Card payment on Razorpay.
5. **Redirect Polling:** Guest lands on `/bookings/{code}`. If status is still `PENDING` while the webhook is in flight, the UI shows *"Confirming your payment..."* and polls `/api/v1/bookings/{code}/status` every 2 seconds for up to 15 seconds.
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
