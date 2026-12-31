# Document 4: Wireframes & Interface Specification

## 4.1 Design System & Performance Targets
- **Visual Direction:** Warm luxury hospitality aesthetic—clean neutral surfaces, high-contrast typography, photography-first layouts.
- **Core Web Vitals:** LCP < 2.5s on 4G mobile, CLS < 0.05, zero horizontal overflow on 390x844 viewports.
- **Media Pipeline:** Reject raw JPEGs in storefront delivery. All uploads to Cloudflare R2 are resized/converted to WebP/AVIF (400px card thumbnail, 1200px gallery view) and rendered with Angular `NgOptimizedImage` (`loading="lazy"` below the fold).

## 4.2 Key Screen Layouts

### Property Detail Page (`/villa/{slug}`)
- **Above the Fold:** 5-photo bento grid (`property_media` ordered by `is_hero DESC, display_order ASC`), property title, city/region, bedroom & max-guest badges, and a sticky booking widget (right rail on desktop; fixed bottom bar with price + "Reserve" CTA on mobile).
- **Booking Widget:** Check-in/out date picker, Adults/Children/Pets stepper, Entire Villa vs. Individual Room radio cards, `meal_plans` toggles (Veg/Non-Veg/Jain), Coupon code box, itemized tariff + GST + Refundable Deposit breakdown, primary **Proceed to Pay** button, and secondary **Chat on WhatsApp** button.
- **Mid/Lower Page:** Categorized amenities grid, room-by-room descriptions, interactive Google Maps embed with travel time from nearest metro, and collapsible House Rules / Cancellation Tier accordion.

### Checkout Page (`/checkout/{holdId}`)
- Two-column layout:
  - **Left:** Primary guest details, special requests, mandatory Government ID check-in notice, countdown timer showing remaining hold time.
  - **Right:** Locked itemized price card (Base Tariff, Extra Guests, Meals, Discount, GST breakdown, Refundable Security Deposit, Total Payable) + **Pay Now** button.

### Homeowner Calendar (`/owner/calendar`)
- Color-coded monthly grid:
  - **Green:** Confirmed `DIRECT` booking
  - **Blue:** Confirmed `WHATSAPP` / `OTA` booking
  - **Gray:** `OWNER_BLOCK`
  - **Orange:** `MAINTENANCE`
- Clicking any open date range opens a 2-click "Block Personal Stay Dates" drawer.

## 4.3 Mandatory Non-Happy States & Edge Handling
- **Skeleton Loaders:** Shimmer placeholders on search result cards, PDP galleries, and calendar grids while fetching.
- **Empty Search State:** Clear message (*"No villas available for these exact dates"*) + quick-action chips for **Flexible Dates (+/- 2 days)** and **Ask WhatsApp Concierge**.
- **Double-Click Prevention:** Disable **Proceed to Pay** immediately on click, show spinner, and send a single `Idempotency-Key`.
- **Hold Expiry Modal:** If the 10-minute timer hits `00:00` before Razorpay opens, display *"Your 10-minute hold expired"* with a 1-click **Re-check Availability** CTA.
- **Offline Caretaker Banner:** In `/ops`, show a subtle amber status bar when offline and queue checkout/KYC photo uploads for automatic background sync.

## 4.4 Deterministic Test Hooks (`data-testid`)
All primary interactive controls must include stable `data-testid` attributes (e.g., `search-city-input`, `search-submit-btn`, `unit-option-entire-villa`, `unit-option-room-{id}`, `meal-plan-toggle`, `coupon-apply-btn`, `proceed-to-pay-btn`, `whatsapp-concierge-btn`, `owner-block-submit-btn`) for Playwright E2E automation.
