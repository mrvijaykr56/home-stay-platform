import { expect, type Page, test } from '@playwright/test';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function selectDateRangeInCalendar(
  page: Page,
  triggerTestId: string,
  checkInIso: string,
  checkOutIso: string,
): Promise<void> {
  await page.getByTestId(triggerTestId).click();
  await expect(page.getByTestId('availability-calendar-modal')).toBeVisible();
  const [yyyy, mm] = checkInIso.split('-');
  const monthLabel = `${SHORT_MONTHS[Number(mm) - 1]} ${yyyy}`;
  await page.getByTestId('calendar-month-select').click();
  await page.getByTestId('calendar-month-select-listbox').getByRole('option', { name: monthLabel }).click();
  await page.getByTestId(`cal-day-${checkInIso}`).click();
  if (!(await page.getByTestId(`cal-day-${checkOutIso}`).isVisible().catch(() => false))) {
    const [endY, endM] = checkOutIso.split('-');
    await page.getByTestId('calendar-month-select').click();
    await page
      .getByTestId('calendar-month-select-listbox')
      .getByRole('option', { name: `${SHORT_MONTHS[Number(endM) - 1]} ${endY}` })
      .click();
  }
  await page.getByTestId(`cal-day-${checkOutIso}`).click();
  await expect(page.getByTestId('availability-calendar-modal')).toBeHidden();
}

test.describe('Unified Guest Storefront SSR, Checkout Double-Click Guard, Polling & RBAC', () => {
  test.use({ serviceWorkers: 'block' });

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/public/config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          onlinePaymentsEnabled: true,
          conciergeWhatsappNumber: '919800000000',
        }),
      });
    });
    await page.route('**/api/v1/telemetry/web-vitals', async (route) => {
      await route.fulfill({ status: 202 });
    });
  });

  test('renders SSR HTML with LodgingBusiness JSON-LD, search flow, empty-state CTAs, and zero mobile overflow', async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    const ssrRes = await request.get('/');
    expect(ssrRes.status()).toBe(200);
    const ssrHtml = await ssrRes.text();
    expect(ssrHtml).toContain('Haven &amp; Hearth');
    expect(ssrHtml).toContain('LodgingBusiness');

    await page.route('**/api/v1/properties*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: [],
          page: 0,
          size: 12,
          totalElements: 0,
          totalPages: 0,
          first: true,
          last: true,
        }),
      });
    });

    await page.goto('/');
    await expect(page.getByTestId('search-city-input')).toBeVisible();
    await page.getByTestId('search-city-input').fill('Lonavala');
    await selectDateRangeInCalendar(page, 'search-open-calendar-btn', '2027-10-10', '2027-10-12');
    await expect(page.getByTestId('search-checkin-display')).toContainText('10 Oct 2027');
    await expect(page.getByTestId('search-checkout-display')).toContainText('12 Oct 2027');
    await page.getByTestId('search-submit-btn').click();

    await expect(page).toHaveURL(/\/stays\/lonavala/);
    await expect(page.locator('h1')).toContainText('Lonavala');
    await expect(page.getByTestId('stays-map-toggle')).toBeHidden();

    const waBtn = page.getByTestId('whatsapp-concierge-btn').first();
    await expect(waBtn).toBeVisible();
    await expect(waBtn).toHaveAttribute('href', /wa\.me\/.*Lonavala/);

    const jsonLd = await page.locator('script#homestay-jsonld').textContent();
    expect(jsonLd).toContain('"@type":"LodgingBusiness"');

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasOverflow).toBe(false);

    const nonBackendErrors = consoleErrors.filter(
      (err) => !err.includes('8080') && !err.includes('ERR_CONNECTION_REFUSED'),
    );
    expect(nonBackendErrors).toEqual([]);
  });

  test('renders Stays map toggle, per-guest split, PDP unit selector, live quote breakdown, and navigates cleanly to checkout', async ({
    page,
  }) => {
    await page.route('**/api/v1/properties?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: [
            {
              id: 'p-1',
              name: 'Villa Sol',
              slug: 'villa-sol',
              city: 'Lonavala',
              state: 'Maharashtra',
              address: 'Tungarli Hills',
              latitude: 18.754,
              longitude: 73.406,
              securityDepositDefault: 10000,
              amenities: ['Private Pool', 'Pet-Friendly'],
              policies: {},
              heroImageUrl: null,
              previewMediaUrls: [
                'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
                'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
              ],
              bedroomCount: 2,
              maxGuests: 8,
              startingNightlyPrice: 16000,
              stayTotal: 32000,
              nights: 2,
              availableUnitCount: 2,
            },
          ],
          page: 0,
          size: 12,
          totalElements: 1,
          totalPages: 1,
          first: true,
          last: true,
        }),
      });
    });

    await page.route('**/api/v1/properties/villa-sol/availability-calendar*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          unitId: 'u-room-2',
          unitName: 'Room 2',
          unitType: 'ROOM',
          currency: 'INR',
          days: [
            { date: '2027-10-10', available: true, nightlyPrice: 5000, minNights: 1, rateSource: 'WEEKDAY' },
            { date: '2027-10-11', available: true, nightlyPrice: 5000, minNights: 1, rateSource: 'WEEKDAY' },
          ],
        }),
      });
    });
    await page.route('**/api/v1/properties/villa-sol/reviews*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          summary: {
            averageRating: 4.9,
            reviewCount: 2,
            caretakerAvg: 5.0,
            cleanlinessAvg: 4.9,
            connectivityAvg: 4.8,
            warmthAvg: 5.0,
          },
          reviews: [
            {
              id: 'r-1',
              guestDisplayName: 'Aarav M.',
              overallRating: 5,
              caretakerScore: 5,
              cleanlinessScore: 5,
              connectivityScore: 5,
              warmthScore: 5,
              comment: 'Thoughtful mountain hospitality.',
              stayMonth: 'October 2026',
              verifiedStay: true,
              createdAt: new Date().toISOString(),
            },
          ],
        }),
      });
    });
    await page.route(/\/api\/v1\/properties\/villa-sol(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          property: {
            id: 'p-1',
            name: 'Villa Sol',
            slug: 'villa-sol',
            city: 'Lonavala',
            state: 'Maharashtra',
            address: 'Tungarli Hills',
            latitude: 18.754,
            longitude: 73.406,
            securityDepositDefault: 10000,
            amenities: ['Private Pool', 'Pet-Friendly'],
            policies: { altitudeFt: 2040, nearestHubDrive: '1h 30m from Pune', roadAccess: 'Private paved gate' },
            heroImageUrl: null,
            bedroomCount: 2,
            maxGuests: 8,
            startingNightlyPrice: 5000,
            stayTotal: null,
            nights: null,
            availableUnitCount: 2,
            averageRating: 4.9,
            reviewCount: 2,
          },
          units: [
            {
              id: 'u-villa',
              propertyId: 'p-1',
              parentUnitId: null,
              name: 'Entire Villa',
              unitType: 'ENTIRE_VILLA',
              baseGuests: 4,
              maxGuests: 8,
              weekdayPrice: 12000,
              weekendPrice: 15000,
              extraGuestPrice: 1500,
              active: true,
            },
            {
              id: 'u-room-2',
              propertyId: 'p-1',
              parentUnitId: 'u-villa',
              name: 'Room 2',
              unitType: 'ROOM',
              baseGuests: 2,
              maxGuests: 3,
              weekdayPrice: 5000,
              weekendPrice: 6000,
              extraGuestPrice: 1000,
              active: true,
            },
          ],
          media: [],
          mealPlans: [],
          availableUnitIds: ['u-room-2'],
        }),
      });
    });

    await page.route('**/api/v1/bookings/quote', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          propertyId: 'p-1',
          unitId: 'u-room-2',
          nights: 2,
          adults: 2,
          children: 0,
          unitAvailable: true,
          baseTariff: 10000,
          extraGuestTotal: 0,
          mealTotal: 0,
          discountAmount: 0,
          appliedCouponCode: null,
          taxableValue: 10000,
          appliedGstPct: 12,
          cgstAmount: 600,
          sgstAmount: 600,
          igstAmount: 0,
          gstAmount: 1200,
          securityDeposit: 10000,
          totalPayable: 21200,
          ecoMode: 'SECTION_9_5',
          nightlyBreakdown: [],
        }),
      });
    });

    await page.goto('/stays/lonavala?checkIn=2027-10-10&checkOut=2027-10-12&adults=2');
    await expect(page.getByTestId('card-per-guest-split').first()).toContainText(/8,?000/);
    await page.getByTestId('stays-map-toggle').click();
    await expect(page.getByTestId('stays-map-panel')).toBeVisible();
    await expect(page.getByTestId('stays-map-panel')).toContainText('18.754');
    await page.getByTestId('stays-map-toggle').click();

    await page.goto('/villa/villa-sol?checkIn=2027-10-10&checkOut=2027-10-12&adults=2');
    await expect(page.locator('h1')).toContainText('Villa Sol');
    await expect(page.getByTestId('unit-option-entire-villa')).toBeDisabled();
    await expect(page.getByTestId('unit-option-room-u-room-2')).toBeEnabled();
    await expect(page.getByTestId('pdp-transparency-grid')).toContainText('1h 30m from Pune');
    await expect(page.getByTestId('pdp-cancellation-timeline')).toContainText('100% Refund');
    await expect(page.getByTestId('quote-breakdown')).toContainText(/21,?200/);
    await expect(page.getByTestId('pdp-per-person-split')).toContainText(/10,?600/);
    await expect(page.getByTestId('whatsapp-concierge-btn')).toHaveAttribute('href', /Villa%20Sol.*21(?:,|%2C)?200/);

    await page.getByTestId('proceed-to-pay-btn').click();
    await expect(page).toHaveURL(/\/checkout\/new/);
  });

  test('checkout double-click sends single Idempotency-Key hold and booking status polls PENDING to CONFIRMED', async ({
    page,
  }) => {
    let holdRequests = 0;
    let statusCalls = 0;

    await page.route('**/api/v1/auth/otp/send', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ttlSeconds":300}' });
    });
    await page.route('**/api/v1/auth/otp/verify', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accessToken: 'guest-jwt-e2e',
          user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919876543210', role: 'GUEST' },
        }),
      });
    });
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accessToken: 'guest-jwt-refreshed',
          user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919876543210', role: 'GUEST' },
        }),
      });
    });
    await page.route('**/api/v1/bookings/quote', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          propertyId: 'p-1',
          unitId: 'u-room-2',
          nights: 2,
          adults: 2,
          children: 0,
          unitAvailable: true,
          baseTariff: 10000,
          extraGuestTotal: 0,
          mealTotal: 0,
          discountAmount: 0,
          appliedCouponCode: null,
          taxableValue: 10000,
          appliedGstPct: 12,
          cgstAmount: 600,
          sgstAmount: 600,
          igstAmount: 0,
          gstAmount: 1200,
          securityDeposit: 5000,
          totalPayable: 16200,
          ecoMode: 'SECTION_9_5',
          nightlyBreakdown: [],
        }),
      });
    });
    await page.route('**/api/v1/bookings/hold', async (route) => {
      holdRequests += 1;
      const idemHeader = route.request().headers()['idempotency-key'];
      expect(idemHeader).toBeTruthy();
      await new Promise((r) => setTimeout(r, 250));
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          bookingId: 'b-1',
          bookingCode: 'HS-E2E99999',
          status: 'PENDING',
          source: 'DIRECT',
          holdTtlMinutes: 10,
          razorpayOrderId: 'order_e2e_1',
          razorpayKeyId: 'rzp_test_stub',
          amountInPaise: 1620000,
          totalPayable: 16200,
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          paymentLinkUrl: null,
        }),
      });
    });
    await page.route('**/api/v1/bookings/HS-E2E99999/status', async (route) => {
      statusCalls += 1;
      const isConfirmed = statusCalls >= 2;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          bookingCode: 'HS-E2E99999',
          status: isConfirmed ? 'CONFIRMED' : 'PENDING',
          source: 'DIRECT',
          propertyId: 'p-1',
          unitId: 'u-room-2',
          checkIn: '2027-10-10',
          checkOut: '2027-10-12',
          adults: 2,
          children: 0,
          totalPayable: 16200,
          securityDeposit: 5000,
          razorpayOrderId: 'order_e2e_1',
          expiresAt: null,
          invoiceNumber: isConfirmed ? 'INV/2026-27/00001' : null,
        }),
      });
    });

    await page.route('**/api/v1/bookings/HS-E2E99999', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          bookingCode: 'HS-E2E99999',
          status: 'CONFIRMED',
          source: 'DIRECT',
          propertyId: 'p-1',
          propertyName: 'Villa Sol',
          propertySlug: 'villa-sol',
          propertyCity: 'Lonavala',
          propertyAddress: 'Tungarli Hills',
          latitude: 18.754,
          longitude: 73.406,
          unitId: 'u-room-2',
          unitName: 'Room 2',
          checkIn: '2027-10-10',
          checkOut: '2027-10-12',
          adults: 2,
          children: 0,
          pets: 0,
          baseTariff: 10000,
          extraGuestTotal: 0,
          mealTotal: 0,
          discountAmount: 0,
          cgstAmount: 600,
          sgstAmount: 600,
          igstAmount: 0,
          gstAmount: 1200,
          securityDeposit: 5000,
          totalPayable: 16200,
          razorpayOrderId: 'order_e2e_1',
          expiresAt: null,
          invoiceNumber: 'INV/2026-27/00001',
        }),
      });
    });

    await page.route('**/api/v1/bookings/HS-E2E99999/kyc', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'kyc-e2e-1',
            bookingId: 'b-1',
            guestName: 'Aarav Mehta',
            idType: 'AADHAAR',
            foreignNational: false,
            verified: false,
            createdAt: new Date().toISOString(),
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
    });

    await page.route('**/api/v1/bookings/HS-E2E99999/invoice/pdf', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        body: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
      });
    });

    await page.route('**/api/v1/properties?size=50', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: [
            {
              id: 'p-1',
              name: 'Villa Sol',
              slug: 'villa-sol',
              city: 'Lonavala',
              state: 'Maharashtra',
              address: 'Tungarli Hills',
              latitude: 18.754,
              longitude: 73.406,
              securityDepositDefault: 10000,
              amenities: [],
              policies: {},
              heroImageUrl: null,
              previewMediaUrls: [
                'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
                'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
              ],
              bedroomCount: 2,
              maxGuests: 8,
              startingNightlyPrice: 5000,
              stayTotal: null,
              nights: null,
              availableUnitCount: 2,
            },
          ],
          page: 0,
          size: 50,
          totalElements: 1,
          totalPages: 1,
          first: true,
          last: true,
        }),
      });
    });

    await page.goto('/checkout/new?unitId=u-room-2&checkIn=2027-10-10&checkOut=2027-10-12&adults=2&children=0');
    await page.getByTestId('checkout-phone-input').fill('9876543210');
    await page.getByTestId('checkout-send-otp-btn').click();
    await page.getByTestId('checkout-otp-input').fill('123456');
    await page.getByTestId('checkout-verify-otp-btn').click();

    const payBtn = page.getByTestId('proceed-to-pay-btn');
    await expect(payBtn).toBeEnabled();
    // Rapid double-click
    await payBtn.dblclick();

    await expect(page.getByTestId('hold-countdown-timer')).toBeVisible();
    await expect(page.getByTestId('dev-simulate-payment-btn')).toBeVisible();
    expect(holdRequests).toBe(1);

    await page.getByTestId('pay-now-confirm-btn').click();
    await expect(page).toHaveURL(/\/bookings\/HS-E2E99999/);
    await expect(page.getByTestId('booking-pending-banner')).toBeVisible();
    await expect(page.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('booking-itemized-summary')).toContainText('Villa Sol');
    await expect(page.getByTestId('download-invoice-btn')).toBeVisible();
    await expect(page.getByTestId('booking-maps-btn')).toBeVisible();
    await expect(page.getByTestId('kyc-submit-btn')).toBeVisible();

    const pdfResPromise = page.waitForResponse((res) =>
      res.url().includes('/api/v1/bookings/HS-E2E99999/invoice/pdf'),
    );
    await page.getByTestId('download-invoice-btn').click();
    expect((await pdfResPromise).status()).toBe(200);

    await page.getByTestId('kyc-guest-name-input').fill('Aarav Mehta');
    await page.getByTestId('kyc-file-input').setInputFiles({
      name: 'aadhaar.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    });
    await page.getByTestId('kyc-submit-btn').click();
    await expect(page.getByTestId('kyc-uploaded-list')).toContainText('Aarav Mehta');
  });

  test('blocks unauthorized access to /owner, /ops, and /admin without downloading restricted lazy chunks', async ({
    page,
  }) => {
    await page.route('**/api/v1/properties*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ content: [], page: 0, size: 12, totalElements: 0, totalPages: 0, first: true, last: true }),
      });
    });
    await page.route('**/api/v1/auth/otp/send', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ttlSeconds":300}' });
    });
    await page.route('**/api/v1/auth/otp/verify', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accessToken: 'guest-jwt-e2e',
          user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919876543210', role: 'GUEST' },
        }),
      });
    });
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accessToken: 'guest-jwt-refreshed',
          user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919876543210', role: 'GUEST' },
        }),
      });
    });

    const initialChunks = new Set<string>();
    const collectInitial = (res: { url: () => string }) => {
      const url = res.url();
      if (url.endsWith('.js')) {
        initialChunks.add(url);
      }
    };
    page.on('response', collectInitial);
    await page.goto('/');
    page.off('response', collectInitial);

    const restrictedChunksLoaded: { url: string; body: string }[] = [];
    page.on('response', async (res) => {
      const url = res.url();
      if (url.endsWith('.js') && !initialChunks.has(url)) {
        const body = await res.text().catch(() => '');
        restrictedChunksLoaded.push({ url, body });
      }
    });

    // Unauthenticated navigation to protected portal redirects to /partner/login?returnUrl=... without downloading restricted portal chunks
    await page.goto('/admin/properties');
    await expect(page).toHaveURL(/\/partner\/login\?returnUrl=%2Fadmin%2Fproperties/);
    await expect(page.getByTestId('login-email-input')).toBeVisible();
    for (const chunk of restrictedChunksLoaded) {
      expect(chunk.body).not.toMatch(/Homeowner Portal|Homestay Caretaker Ops|Super Admin Console/);
    }
    restrictedChunksLoaded.length = 0;

    // Sign in as GUEST via pure guest /login (zero partner/staff UI) -> lands on /
    await page.goto('/login');
    await expect(page.getByTestId('login-tab-password')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/Caretaker|Super Admin|Homeowner/i);
    await page.getByTestId('login-phone-input').fill('+919876543210');
    await page.getByTestId('login-otp-submit').click();
    await page.getByTestId('login-otp-input').fill('123456');
    await page.getByTestId('login-otp-submit').click();
    await expect(page).toHaveURL(/\/$/);
    restrictedChunksLoaded.length = 0;

    // Authenticated GUEST attempting /owner, /ops, /admin -> redirected to /unauthorized with zero restricted chunks loaded
    for (const forbiddenRoute of ['/owner/dashboard', '/ops/today', '/admin/finance']) {
      await page.goto(forbiddenRoute);
      await expect(page).toHaveURL(/\/unauthorized/);
      await expect(page.getByTestId('unauthorized-page')).toBeVisible();
    }
    expect(restrictedChunksLoaded).toEqual([]);
  });

  test('supports interactive map bounds search, dual-month calendar modal, verified reviews, and collaborative /shortlist/:token voting', async ({
    page,
  }) => {
    await page.route('**/api/v1/telemetry/web-vitals', async (route) => {
      await route.fulfill({ status: 202 });
    });
    await page.route('**/api/v1/properties*', async (route) => {
      const url = route.request().url();
      const filteredByBounds = url.includes('minLat=');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: filteredByBounds
            ? [
                {
                  id: 'p-muk',
                  name: 'Nanda Skyglass Chalet',
                  slug: 'nanda-skyglass-mukteshwar',
                  city: 'Mukteshwar',
                  state: 'Uttarakhand',
                  address: 'Sitla',
                  latitude: 29.47,
                  longitude: 79.64,
                  securityDepositDefault: 14000,
                  amenities: ['Snow View'],
                  policies: { altitudeFt: 7200 },
                  heroImageUrl: null,
                  bedroomCount: 3,
                  maxGuests: 9,
                  startingNightlyPrice: 22000,
                  stayTotal: null,
                  nights: null,
                  availableUnitCount: 3,
                  averageRating: 4.9,
                  reviewCount: 2,
                },
              ]
            : [
                {
                  id: 'p-muk',
                  name: 'Nanda Skyglass Chalet',
                  slug: 'nanda-skyglass-mukteshwar',
                  city: 'Mukteshwar',
                  state: 'Uttarakhand',
                  address: 'Sitla',
                  latitude: 29.47,
                  longitude: 79.64,
                  securityDepositDefault: 14000,
                  amenities: ['Snow View'],
                  policies: { altitudeFt: 7200 },
                  heroImageUrl: null,
                  bedroomCount: 3,
                  maxGuests: 9,
                  startingNightlyPrice: 22000,
                  stayTotal: null,
                  nights: null,
                  availableUnitCount: 3,
                  averageRating: 4.9,
                  reviewCount: 2,
                },
                {
                  id: 'p-corb',
                  name: 'Amrai Safari Homestead',
                  slug: 'amrai-safari-jim-corbett',
                  city: 'Jim Corbett',
                  state: 'Uttarakhand',
                  address: 'Dhikuli',
                  latitude: 29.46,
                  longitude: 79.13,
                  securityDepositDefault: 15000,
                  amenities: ['Private Pool'],
                  policies: { altitudeFt: 1280 },
                  heroImageUrl: null,
                  bedroomCount: 4,
                  maxGuests: 12,
                  startingNightlyPrice: 24000,
                  stayTotal: null,
                  nights: null,
                  availableUnitCount: 4,
                  averageRating: 4.8,
                  reviewCount: 2,
                },
              ],
          page: 0,
          size: 20,
          totalElements: filteredByBounds ? 1 : 2,
          totalPages: 1,
        }),
      });
    });

    await page.goto('/stays/all');
    await expect(page.getByTestId('stays-map-toggle')).toBeVisible();
    await page.getByTestId('stays-map-toggle').click();
    await expect(page.getByTestId('stays-interactive-map')).toBeVisible();
    await expect(page.getByTestId('map-pin-nanda-skyglass-mukteshwar')).toBeVisible();

    await page.getByTestId('map-search-area-btn').click();
    await expect(page.getByTestId('villa-card')).toHaveCount(1);
    await expect(page.getByTestId('stays-open-calendar-btn')).toBeVisible();
    await page.getByTestId('stays-open-calendar-btn').click();
    await expect(page.getByTestId('availability-calendar-modal')).toBeVisible();
    await page.getByTestId('calendar-close-btn').click();

    await page.route('**/api/v1/shortlists', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          shareToken: 'SHORT123',
          title: 'Kumaon Group Shortlist',
          checkIn: null,
          checkOut: null,
          adults: 4,
          children: 0,
          properties: [
            {
              id: 'p-muk',
              name: 'Nanda Skyglass Chalet',
              slug: 'nanda-skyglass-mukteshwar',
              city: 'Mukteshwar',
              state: 'Uttarakhand',
              address: 'Sitla',
              latitude: 29.47,
              longitude: 79.64,
              securityDepositDefault: 14000,
              amenities: ['Snow View'],
              policies: { altitudeFt: 7200 },
              heroImageUrl: null,
              bedroomCount: 3,
              maxGuests: 9,
              startingNightlyPrice: 22000,
              stayTotal: null,
              nights: null,
              availableUnitCount: 3,
              averageRating: 4.9,
              reviewCount: 2,
            },
          ],
          votes: { 'p-muk': 0 },
          createdAt: new Date().toISOString(),
        }),
      });
    });
    let votes = 0;
    await page.route('**/api/v1/shortlists/SHORT123/vote', async (route) => {
      votes += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          shareToken: 'SHORT123',
          title: 'Kumaon Group Shortlist',
          checkIn: null,
          checkOut: null,
          adults: 4,
          children: 0,
          properties: [
            {
              id: 'p-muk',
              name: 'Nanda Skyglass Chalet',
              slug: 'nanda-skyglass-mukteshwar',
              city: 'Mukteshwar',
              state: 'Uttarakhand',
              address: 'Sitla',
              latitude: 29.47,
              longitude: 79.64,
              securityDepositDefault: 14000,
              amenities: ['Snow View'],
              policies: { altitudeFt: 7200 },
              heroImageUrl: null,
              bedroomCount: 3,
              maxGuests: 9,
              startingNightlyPrice: 22000,
              stayTotal: null,
              nights: null,
              availableUnitCount: 3,
              averageRating: 4.9,
              reviewCount: 2,
            },
          ],
          votes: { 'p-muk': votes },
          createdAt: new Date().toISOString(),
        }),
      });
    });
    await page.route('**/api/v1/shortlists/SHORT123', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          shareToken: 'SHORT123',
          title: 'Kumaon Group Shortlist',
          checkIn: null,
          checkOut: null,
          adults: 4,
          children: 0,
          properties: [
            {
              id: 'p-muk',
              name: 'Nanda Skyglass Chalet',
              slug: 'nanda-skyglass-mukteshwar',
              city: 'Mukteshwar',
              state: 'Uttarakhand',
              address: 'Sitla',
              latitude: 29.47,
              longitude: 79.64,
              securityDepositDefault: 14000,
              amenities: ['Snow View'],
              policies: { altitudeFt: 7200 },
              heroImageUrl: null,
              bedroomCount: 3,
              maxGuests: 9,
              startingNightlyPrice: 22000,
              stayTotal: null,
              nights: null,
              availableUnitCount: 3,
              averageRating: 4.9,
              reviewCount: 2,
            },
          ],
          votes: { 'p-muk': votes },
          createdAt: new Date().toISOString(),
        }),
      });
    });

    await page.getByTestId('card-save-btn').first().click();
    await expect(page.getByTestId('guest-shortlist-create-btn')).toBeVisible();
    await page.getByTestId('guest-shortlist-create-btn').click();
    await expect(page).toHaveURL(/\/shortlist\/SHORT123/);
    await expect(page.getByTestId('shortlist-votes-nanda-skyglass-mukteshwar')).toContainText('0 votes');
    await page.getByTestId('shortlist-vote-btn-nanda-skyglass-mukteshwar').click();
    await expect(page.getByTestId('shortlist-votes-nanda-skyglass-mukteshwar')).toContainText('1 vote');
  });

  test('switches PDP and Checkout to WhatsApp-only mode when onlinePaymentsEnabled is false', async ({ page }) => {
    await page.route('**/api/v1/public/config', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          onlinePaymentsEnabled: false,
          conciergeWhatsappNumber: '919988776655',
        }),
      });
    });

    await page.route(/\/api\/v1\/properties\/nanda-skyglass-mukteshwar(\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          property: {
            id: 'p-wa',
            name: 'Nanda Skyglass Chalet',
            slug: 'nanda-skyglass-mukteshwar',
            city: 'Mukteshwar',
            state: 'Uttarakhand',
            address: 'Sitla',
            latitude: 29.47,
            longitude: 79.64,
            securityDepositDefault: 14000,
            amenities: ['Snow View'],
            policies: { altitudeFt: 7200 },
            heroImageUrl: null,
            bedroomCount: 3,
            maxGuests: 9,
            startingNightlyPrice: 22000,
            stayTotal: 44000,
            nights: 2,
            availableUnitCount: 3,
            averageRating: 4.9,
            reviewCount: 2,
          },
          units: [
            {
              id: 'u-wa-villa',
              propertyId: 'p-wa',
              parentUnitId: null,
              name: 'Entire Chalet',
              unitType: 'ENTIRE_VILLA',
              baseGuests: 6,
              maxGuests: 9,
              weekdayPrice: 22000,
              weekendPrice: 25000,
              extraGuestPrice: 1500,
              active: true,
            },
          ],
          mealPlans: [],
          media: [],
          availableUnitIds: ['u-wa-villa'],
        }),
      });
    });
    await page.route('**/api/v1/properties/nanda-skyglass-mukteshwar/availability-calendar*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ days: [] }) });
    });
    await page.route('**/api/v1/properties/nanda-skyglass-mukteshwar/reviews', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ summary: null, reviews: [] }),
      });
    });
    await page.route('**/api/v1/bookings/quote', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          unitId: 'u-wa-villa',
          checkIn: '2028-05-10',
          checkOut: '2028-05-12',
          nights: 2,
          baseTariff: 44000,
          extraGuestTotal: 0,
          mealTotal: 0,
          discountAmount: 0,
          appliedCouponCode: null,
          cgstAmount: 3960,
          sgstAmount: 3960,
          igstAmount: 0,
          gstAmount: 7920,
          securityDeposit: 14000,
          totalPayable: 65920,
          unitAvailable: true,
          available: true,
          gstSlabPercentage: 18,
        }),
      });
    });

    await page.goto('/villa/nanda-skyglass-mukteshwar');
    await expect(page.getByTestId('proceed-to-pay-btn')).toHaveCount(0);
    const primaryWa = page.getByTestId('whatsapp-concierge-btn');
    await expect(primaryWa).toBeVisible();
    await expect(primaryWa).toContainText('Book via WhatsApp Concierge');
    await expect(primaryWa).toHaveAttribute('href', /https:\/\/wa\.me\/919988776655\?/);
    await expect(page.getByTestId('pdp-whatsapp-only-note')).toBeVisible();

    await page.goto('/checkout/new?slug=nanda-skyglass-mukteshwar&unitId=u-wa-villa&checkIn=2028-05-10&checkOut=2028-05-12&adults=4');
    await expect(page.getByTestId('checkout-whatsapp-only-notice')).toBeVisible();
    await expect(page.getByTestId('proceed-to-pay-btn')).toHaveCount(0);
    await expect(page.getByTestId('checkout-whatsapp-cta')).toHaveAttribute('href', /https:\/\/wa\.me\/919988776655\?/);
  });
});
