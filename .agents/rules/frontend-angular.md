---
trigger: glob
globs: "frontend/**/*.ts"
description: Angular 21/22 SSR, PWA, Signals, SEO Schema, Performance, and Playwright E2E standards
---

# Frontend Engineering Rules (Angular 21/22)

## Architecture & State
- Use standalone components, Angular Signals (`signal`, `computed`, `effect`), and zoneless change detection.
- Share TypeScript API contracts and DTO interfaces from a common library (`libs/shared-models`) across `www`, `owner`, `ops`, and `admin`.
- Keep `www` (Guest Storefront) strictly **SSR-safe**: never access `window`, `document`, or `localStorage` without guarding via `isPlatformBrowser(platformId)`.
- Inject valid JSON-LD `LodgingBusiness` structured data on every `/stays/{city}` and `/villa/{slug}` route during SSR.

## Mandatory UX & Non-Happy States
- **Loading States:** Render skeleton shimmer loaders on search results, PDP bento galleries, and calendar grids (no blank white flashes).
- **Empty Search States:** Display *"No villas available for these exact dates"* alongside 1-click chips for *Flexible Dates (+/- 2 days)* and a pre-filled **WhatsApp Concierge** CTA.
- **Double-Click Protection:** Immediately disable **Proceed to Pay** and form submit buttons with a spinner while an HTTP request is in flight, and attach a client-generated `Idempotency-Key` UUID to `POST /api/v1/bookings/hold`.
- **Webhook Redirect Polling:** On `/bookings/{code}`, if the booking status is still `PENDING` upon return from Razorpay, display *"Confirming your payment..."* and poll `/api/v1/bookings/{code}/status` every 2 seconds (up to 15 seconds) before showing a fallback message.
- **Lock Expiry Handling:** Show an actionable modal if the 10-minute checkout hold expires before payment.
- **Caretaker PWA (`ops`):** Cache `/today` arrivals/departures/meal headcounts via Angular Service Worker and queue offline photo/KYC uploads until connectivity resumes.

## Media & Testability
- Use `NgOptimizedImage` with `loading="lazy"` below the fold; serve WebP/AVIF variants (400px thumbnails, 1200px gallery) from Cloudflare R2 CDN.
- Add deterministic `data-testid` attributes to all interactive controls (search inputs, date pickers, unit selectors, meal toggles, pay button, owner block modal, caretaker check-in buttons) for Playwright E2E tests.
