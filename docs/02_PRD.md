# Document 2: Product Requirements Document (PRD — Phase 1 MVP)

## 2.1 User Personas & Roles
1. **Guest:** Searches villas by destination, dates, and group size; compares amenities; books entire villa or individual rooms; adds meal plans & coupons; pays via UPI/card; downloads GST invoice; uploads pre-arrival KYC IDs.
2. **Homeowner:** Views live occupancy metrics and booking calendar; blocks dates for personal family stays; downloads monthly payout ledger statements.
3. **Caretaker (On-Ground Ops):** Mobile-first OTP login; views today's arrivals, departures, and meal headcounts (KOT); verifies guest KYC IDs; logs checkout inspections and damage reports.
4. **Super Admin:** Onboards properties, rooms, media, meal plans, and coupons; configures seasonal/festival pricing and GST tax rules; logs offline WhatsApp bookings with payment links; manages cancellations/refunds and monthly settlements.

## 2.2 Detailed Functional Requirements & Acceptance Criteria

| Module | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **Search & Discovery** | Filter by Destination, Check-in/Check-out, Adults/Children/Pets, Bedrooms, Price Range, and Tags (*Private Pool, Pet-Friendly, Lawn, Workation Wi-Fi*). | Returns only properties with zero overlapping `availability_blocks` on required physical rooms for `[check_in, check_out)`. Displays computed total stay price including weekend/festival overrides. |
| **Dual Inventory (Leaf-Unit Rule)** | Book either the **Entire Villa** or **Individual Rooms**. | Only physical `ROOM` units are blocked in `availability_blocks`. Booking *Entire Villa* atomically blocks all child rooms. Booking *Room 1* blocks *Entire Villa* availability while keeping *Room 2* independently bookable without conflict. |
| **Pricing, Meals & Coupons** | Compute nightly base tariff + weekend/festival overrides + extra-guest slabs + `meal_plans` + `coupons` + dynamic `tax_rules` GST + refundable deposit. | Formula: `TaxableValue = (BaseTariff + ExtraGuestFee + MealTotal - DiscountAmount)`. `TotalPayable = TaxableValue + DynamicGST + RefundableDeposit`. Same-day turnover `[Oct 10, Oct 12)` and `[Oct 12, Oct 14)` is allowed. |
| **Checkout & Source-Aware Holds** | Prevent concurrent double-bookings during payment without expiring WhatsApp leads prematurely. | `DIRECT` web checkout acquires a **10-minute** Redis lock and `PENDING` hold. `WHATSAPP` Admin bookings support configurable **60–360 minute** hold TTLs paired with a Razorpay Payment Link. |
| **WhatsApp Concierge** | Capture high-intent Indian group inquiries seamlessly. | Persistent CTA on PDP and Empty Search opens `wa.me` with pre-filled context: property name, dates, guest count, and live quoted price. |
| **Admin Manual Bookings** | Convert WhatsApp inquiries inside the PMS without spreadsheets. | Admin creates a `WHATSAPP`-source booking, locks inventory, generates a 1-click Razorpay Payment Link (`payment_link_url`), and triggers automated confirmation + invoice on payment. |
| **Cancellations & Refunds** | Enforce standardized cancellation tiers and traceable refunds. | Default tiers: 100% refund > 14 days pre-check-in; 50% refund 7–14 days; 0% refund < 7 days. Releases `availability_blocks`, records `booking_refunds` (`razorpay_refund_id`), and appends a compensating `REFUND_ADJUSTMENT` row to `payout_ledger`. |
| **Homeowner Portal** | Self-service calendar & payout transparency. | Owner can block open future dates (`OWNER_BLOCK`) which immediately blocks physical rooms from guest search; downloads monthly payout statement. |
| **Caretaker PWA** | Reliable on-ground check-in/out execution. | OTP login; displays today's arrivals, departures, meal headcounts (Veg/Non-Veg/Jain); views signed KYC IDs; marks `CHECKED_IN` and `COMPLETED`. |

## 2.3 Phase 1 Scope Lock (Deferred to Phase 2)
- Automated 2-way OTA Channel Manager API sync (Phase 1 uses Admin manual entry + basic iCal export).
- Automated Razorpay Route split payouts (Phase 1 uses monthly manual bank transfers backed by `payout_ledger`).
- AI dynamic pricing integration (Phase 1 uses rule-based weekday/weekend/`pricing_overrides` calendars).
