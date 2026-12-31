# Document 1: Business Requirements Document (BRD)

## 1.1 Executive Summary
Build an asset-light, multi-property managed homestay and luxury villa hospitality platform targeting Indian group leisure travel (6–14 guests: family getaways, milestone celebrations, weekend trips, and corporate off-sites). Rather than owning real estate or operating as an uncurated open listing marketplace, the platform partners with private vacation homeowners to standardize operations, pricing, marketing, and on-ground guest hospitality under a unified brand.

## 1.2 Commercial & Revenue Model
- **Management / Booking Commission:** Configurable 20%–30% commission on gross room tariff charged to homeowners.
- **High-Margin Ancillary Revenue:** Pre-booked meal packages (Veg, Non-Veg, Jain, Kids per head), bonfire/BBQ setups, extra mattresses, airport transfers, and celebration/event decor.
- **Direct-First Economics:** Target 70%–80% direct bookings through local-intent SEO landing pages and a WhatsApp Concierge workflow, reducing reliance on OTAs (15%–25% commission).

## 1.3 India Regulatory, Tax & Legal Compliance
- **Homeowner Contract Alignment (Critical):** Homeowner contracts must be legally vetted by a Chartered Accountant as an **E-Commerce Operator (ECO) agency / management agreement** rather than a lease/sub-lease (a lease shifts 100% accommodation GST liability onto the platform regardless of owner status).
- **GST E-Commerce Operator (ECO) Branching:**
  - **Unregistered Property Owner (CGST Section 9(5)):** Platform acts as the *deemed supplier* of accommodation. Platform collects applicable GST from the guest, issues a sequential FY tax invoice, and remits GST directly in cash.
  - **GST-Registered Property Owner (CGST Section 52):** Homeowner is responsible for accommodation GST. Platform deducts **0.5% TCS** (0.25% CGST + 0.25% SGST intra-state, or 0.5% IGST inter-state) on net taxable supplies and prepares monthly **GSTR-8** return exports.
  - **Platform Commission Invoice (Both Cases):** Platform raises a separate B2B tax invoice (**18% GST**) to the homeowner for its management/platform fee.
  - **Dynamic Tax Slabs:** Accommodation GST percentages are loaded from a configurable `tax_rules` table—never hardcoded—to stay compliant with GST Council revisions.
- **Security Deposit Liability:** Refundable security deposits are excluded from taxable value and GST calculations and tracked as a separate liability.
- **Guest KYC & Local Law:** Mandatory government photo ID (Aadhaar, Passport, Driving License, or Voter ID) for all adult guests prior to check-in. Foreign nationals require Passport & Visa capture for **FRRO Form C** compliance.

## 1.4 Target Business KPIs (Phase 1: 0–15 Properties)
- **Direct Booking Conversion Rate:** > 2.5% of search-to-checkout sessions.
- **Inventory Integrity:** Zero double-booking incidents across direct web and offline/WhatsApp channels.
- **Mobile Performance:** Largest Contentful Paint (LCP) < 2.5 seconds on 4G mobile.
- **Owner Self-Service:** > 80% of personal owner date blocks executed directly via the Homeowner Portal.
