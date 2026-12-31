---
trigger: model_decision
description: Apply when implementing pricing quotes, Indian GST ECO rules, invoices, refunds, or payout ledger logic
---

# India Hospitality GST & Payout Ledger Rules

## Arithmetic Precision
- Use `java.math.BigDecimal` with `RoundingMode.HALF_UP` (scale 2) for every currency, percentage, tax, and payout calculation. Never use `double` or `float`.

## Dynamic Tax Slabs & Security Deposits
- Load active GST slab rates dynamically from the `tax_rules` table based on net nightly room tariff per unit (`effective_from <= check_in`). Never hardcode 12% or 18% accommodation GST in Java.
- Split intra-state tax evenly into `CGST` + `SGST` and inter-state tax into `IGST`.
- **Refundable Security Deposit:** Completely excluded from taxable supply value and GST calculations; track as a separate liability field (`bookings.security_deposit`).

## GST E-Commerce Operator (ECO) Branching
- **Case A — Owner `gst_registered = FALSE` (CGST Section 9(5)):**
  - Platform acts as deemed supplier of accommodation.
  - Platform collects accommodation GST from guest, issues sequential FY tax invoice (`invoices`, e.g., `INV/2026-27/0001`), and remits GST to government.
  - `tcs_deducted = 0.00`.
- **Case B — Owner `gst_registered = TRUE` (CGST Section 52):**
  - Owner is liable for accommodation GST.
  - Platform deducts **0.5% TCS** (`0.005 * net_taxable_value`, split `0.25% CGST + 0.25% SGST` intra-state or `0.5% IGST` inter-state) and stores data for monthly **GSTR-8** export.
- **Platform Commission B2B Invoice (Both Cases):**
  - `platform_commission = gross_tariff * (property.commission_pct / 100)`
  - `gst_on_commission = platform_commission * 0.18` (separate B2B tax invoice raised to homeowner).
- **Net Owner Payout:**
  - `net_owner_payout = gross_tariff + meal_revenue - platform_commission - gst_on_commission - tcs_deducted` (plus accommodation GST pass-through in Case B when collected on owner's behalf).

## Ledger Immutability & Refunds
- `payout_ledger` is strictly **append-only**. Never `UPDATE` or `DELETE` historical financial rows.
- Cancellations create a `booking_refunds` record (storing `razorpay_refund_id` and applied cancellation tier) and append a compensating `payout_ledger` row with `entry_type = 'REFUND_ADJUSTMENT'`.
