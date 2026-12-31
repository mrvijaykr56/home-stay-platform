---
trigger: glob
globs: "frontend/**/*.ts"
description: Angular 21/22 SSR, PWA, Signals, SEO Schema, Performance, and Playwright E2E standards
---

# Frontend Engineering Rules (Angular 21/22)

## Architecture & State
- Use standalone components, Angular Signals (`signal`, `computed`, `effect`), and zoneless change detection inside the single unified Angular application served on `http://localhost:4200`.
- Keep all role portals (`/owner/*`, `/ops/*`, `/admin/*`) strictly lazy-loaded (`loadChildren`) and protected by functional `authGuard` + `roleGuard(allowedRoles)` on BOTH `canMatch` and `canActivate` so unauthorized users cannot trigger portal chunk downloads.
- Share TypeScript API contracts, auth state, interceptor, and guards from `libs/shared-models` (`@homestay/shared-models`) across guest, owner, ops, and admin features.
- Keep Hybrid SSR/CSR cleanly configured in `src/app/app.routes.server.ts`: `RenderMode.Server` exclusively for public SEO routes (`/`, `/stays/:city`, `/villa/:slug`) and `RenderMode.Client` for `/checkout/:holdId`, `/bookings/:code`, `/login`, `/unauthorized`, and `/owner/**`, `/ops/**`, `/admin/**`.
- Keep the Guest Storefront (`/`, `/stays/:city`, `/villa/:slug`, `/checkout/:holdId`, `/bookings/:code`) and `GuestShellComponent` strictly **SSR-safe** and Material-free: never access `window`, `document`, or `localStorage` without guarding via `isPlatformBrowser(platformId)`.
- Proxy browser `/api/**` and `/media/**` same-origin through `proxy.conf.json` (dev) and `src/server.ts` (built SSR) so `HttpOnly; SameSite=Strict` refresh cookies align seamlessly on `localhost:4200`.
- Inject valid JSON-LD `LodgingBusiness` structured data on every `/stays/{city}` and `/villa/{slug}` route during SSR.

## Mandatory UX & Non-Happy States
- **Loading States:** Render skeleton shimmer loaders on search results, PDP bento galleries, and calendar grids (no blank white flashes).
- **Empty Search States:** Display *"No villas available for these exact dates"* alongside 1-click chips for *Flexible Dates (+/- 2 days)* and a pre-filled **WhatsApp Concierge** CTA.
- **Double-Click Protection:** Immediately disable **Proceed to Pay** and form submit buttons with a spinner while an HTTP request is in flight, and attach a client-generated `Idempotency-Key` UUID to `POST /api/v1/bookings/hold`.
- **Webhook Redirect Polling:** On `/bookings/{code}`, if the booking status is still `PENDING` upon return from Razorpay, display *"Confirming your payment..."* and poll `/api/v1/bookings/{code}/status` every 2 seconds (up to 15 seconds) before showing a fallback message.
- **Lock Expiry Handling:** Show an actionable modal if the 10-minute checkout hold expires before payment.
- **Caretaker PWA (`/ops`):** Cache `/api/v1/ops/today` arrivals/departures/meal headcounts via Angular Service Worker (`ngsw-config.json`)—without caching guest availability or checkout endpoints—and queue offline photo/KYC uploads until connectivity resumes.

## Media & Testability
- Use `NgOptimizedImage` with `loading="lazy"` below the fold; serve WebP/AVIF variants (400px thumbnails, 1200px gallery) from Cloudflare R2 CDN.
- Add deterministic `data-testid` attributes to all interactive controls (search inputs, date pickers, unit selectors, meal toggles, pay button, owner block modal, caretaker check-in buttons) for Playwright E2E tests.
