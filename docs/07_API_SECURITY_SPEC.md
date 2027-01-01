# Document 7: API Specification & Security / RBAC Plan

## 7.1 Core REST API Endpoints (v1)

| Method & Endpoint | Role | Key Request / Response Contract |
| :--- | :--- | :--- |
| `POST /api/v1/auth/otp/send` | Public | Req: `{ phone }` → Res: `{ ttlSeconds: 300 }`. Redis rate limit: max 3 req / 10 min per phone. |
| `POST /api/v1/auth/otp/verify` | Public | Req: `{ phone, otp }` → Res: `{ accessToken, user }` + `HttpOnly; Secure; SameSite=Strict` refresh cookie. |
| `GET /api/v1/properties` | Public | Query: `city, checkIn, checkOut, adults, children, pool, petFriendly, minLat, maxLat, minLng, maxLng, tag, sort, page, size` → Paginated available properties with live stay price & review averages. |
| `GET /api/v1/properties/{slug}` | Public | Full property details, ordered `property_media`, `units`, `meal_plans`, amenities, policies. |
| `GET /api/v1/properties/{slug}/availability-calendar` | Public | Day-by-day Leaf-Unit resolved availability (`availability_blocks` + un-expired `PENDING` holds), `pricing_overrides`, and `minNights`. |
| `GET /api/v1/properties/{slug}/reviews` | Public | Verified guest review summary (Caretaker, Cleanliness, Wi-Fi, Warmth sub-scores) & review list. |
| `POST /api/v1/shortlists` | Public | Creates a shareable group shortlist (`shareToken`) for comparing properties across stay dates. |
| `GET /api/v1/shortlists/{token}` & `/vote` | Public | Retrieves a group shortlist board and atomically increments property upvotes (`PESSIMISTIC_WRITE`). |
| `POST /api/v1/telemetry/web-vitals` | Public | Accepts allowlisted Core Web Vitals (`LCP`, `INP`, `CLS`, `TTFB`, `FCP`) & guest funnel step events (`202 Accepted`, zero PII). |
| `POST /api/v1/bookings/quote` | Public | Req: `{ unitId, checkIn, checkOut, adults, children, mealPlanId, couponCode }` → Exact `BigDecimal` breakdown (Tariff, Extra Guests, Meals, Discount, CGST/SGST/IGST, Security Deposit, Total). |
| `POST /api/v1/bookings/hold` | `GUEST` | Header: `Idempotency-Key` (mandatory). Acquires Redis locks (`unit_id ASC`, 10-min TTL) → Res `201`: `{ bookingCode, razorpayOrderId, expiresAt }`. Returns `409 Conflict` if unavailable. |
| `GET /api/v1/bookings/{code}/status` & `/events` | `GUEST` | Lightweight polling endpoint and `text/event-stream` SSE stream for `/bookings/{code}` confirmation (`PENDING`, `CONFIRMED`, `EXPIRED`). |
| `POST /api/v1/bookings/{code}/review` | `GUEST` | Gated strictly to `COMPLETED` bookings belonging to the guest (`1` verified review per booking; `409` duplicate). |
| `POST /api/v1/bookings/{code}/kyc` | `GUEST` | Uploads government ID image to **private** R2 bucket; records `guest_kyc`. |
| `POST /api/v1/webhooks/razorpay` | System | Header: `X-Razorpay-Signature`. Verifies HMAC-SHA256, idempotently confirms booking, inserts Leaf-Unit `availability_blocks`, `invoices`, `payout_ledger`, and `outbox_events`. |
| `POST /api/v1/owner/blocks` | `OWNER` | Req: `{ propertyId, unitId, startDate, endDate, reason }` → Blocks physical rooms (`OWNER_BLOCK`). |
| `GET /api/v1/owner/payouts` | `OWNER` | Query: `month=YYYY-MM` → Scoped `payout_ledger` rows + monthly totals. |
| `GET /api/v1/ops/today` | `CARETAKER` | Returns today's arrivals, departures, meal headcounts (Veg/Non-Veg/Jain), and KYC status for assigned properties. |
| `GET /api/v1/ops/kyc/{id}/signed-url` | `CARETAKER` / `ADMIN` | Returns a 5-minute pre-signed private R2 URL after verifying property assignment. |
| `POST /api/v1/admin/bookings/manual` | `ADMIN` | Creates `WHATSAPP` booking with configurable `holdTtlMinutes` (60–360) and returns Razorpay Payment Link URL. |
| `POST /api/v1/admin/bookings/{code}/cancel` | `ADMIN` | Computes cancellation tier refund, calls Razorpay Refund API, frees `availability_blocks`, appends `REFUND_ADJUSTMENT` ledger row. |
| `GET /api/v1/admin/finance/gstr8?month=YYYY-MM` | `ADMIN` | Exports CSV/JSON dataset for monthly Section 52 TCS GSTR-8 filing. |

## 7.2 Security & RBAC Matrix

| Resource Scope | `GUEST` | `OWNER` | `CARETAKER` | `ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Public Search & Quotes | Allow | Allow | Allow | Allow |
| Own Bookings & Own KYC Upload | Allow | Deny | Deny | Allow |
| Owned Property Calendar & Payouts | Deny | **Own Only** | Deny | Allow |
| Assigned Property `/ops/today` & KYC View | Deny | Deny | **Assigned Only** | Allow |
| Property Onboarding, Manual Bookings, Refunds, GSTR-8 | Deny | Deny | Deny | Allow |

## 7.3 Mandatory Security Guardrails
- **IDOR Prevention:** Never trust `propertyId`, `ownerId`, or `bookingId` from client requests without server-side ownership/assignment checks inside the repository/service layer.
- **Secrets Hygiene:** All Razorpay, JWT, DB, R2, and WhatsApp secrets injected via environment variables only.
- **Audit Logging:** Log all `ADMIN` manual bookings, refunds, pricing overrides, and `OWNER` date blocks with actor `user_id` and timestamp.
