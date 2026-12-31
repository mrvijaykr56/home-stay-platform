import { expect, test } from '@playwright/test';

test.describe('Sprint 3 Guest Storefront SSR, Checkout Double-Click Guard & Polling', () => {
  test.use({ baseURL: 'http://127.0.0.1:4000' });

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
    await page.getByTestId('search-checkin-input').fill('2027-10-10');
    await page.getByTestId('search-checkout-input').fill('2027-10-12');
    await page.getByTestId('search-submit-btn').click();

    await expect(page).toHaveURL(/\/stays\/lonavala/);
    await expect(page.locator('h1')).toContainText('Lonavala');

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

  test('renders PDP unit selector, live quote breakdown, and navigates cleanly to checkout', async ({
    page,
  }) => {
    await page.route('**/api/v1/properties/villa-sol*', async (route) => {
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
            latitude: null,
            longitude: null,
            securityDepositDefault: 10000,
            amenities: ['Private Pool', 'Pet-Friendly'],
            policies: {},
            heroImageUrl: null,
            bedroomCount: 2,
            maxGuests: 8,
            startingNightlyPrice: 5000,
            stayTotal: null,
            nights: null,
            availableUnitCount: 2,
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

    await page.goto('/villa/villa-sol?checkIn=2027-10-10&checkOut=2027-10-12&adults=2');
    await expect(page.locator('h1')).toContainText('Villa Sol');
    await expect(page.getByTestId('unit-option-entire-villa')).toBeDisabled();
    await expect(page.getByTestId('unit-option-room-u-room-2')).toBeEnabled();
    await expect(page.getByTestId('quote-breakdown')).toContainText(/21,?200/);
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
    expect(holdRequests).toBe(1);

    await page.getByTestId('pay-now-confirm-btn').click();
    await expect(page).toHaveURL(/\/bookings\/HS-E2E99999/);
    await expect(page.getByTestId('booking-pending-banner')).toBeVisible();
    await expect(page.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('download-invoice-btn')).toBeVisible();
    await expect(page.getByTestId('kyc-submit-btn')).toBeVisible();
  });
});
