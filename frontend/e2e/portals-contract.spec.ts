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
  await page.getByTestId('calendar-month-select').click();
  await page
    .getByTestId('calendar-month-select-listbox')
    .getByRole('option', { name: `${SHORT_MONTHS[Number(mm) - 1]} ${yyyy}` })
    .click();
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

test.describe('Unified Single-Port Portals: Owner, Caretaker PWA & Admin E2E', () => {
  test.use({ serviceWorkers: 'block' });

  test('owner portal renders dashboard, blocks personal dates, and shows payouts on :4200', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.route('**/api/v1/public/config', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ onlinePaymentsEnabled: true, conciergeWhatsappNumber: '919800000000' }),
        });
      });
      await page.route('**/api/v1/auth/login', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            accessToken: 'owner-jwt-e2e',
            user: { id: 'o-1', fullName: 'Owner Alpha', email: 'owner@test.in', phone: null, role: 'OWNER' },
          }),
        });
      });
      await page.route('**/api/v1/owner/dashboard', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ownerName: 'Owner Alpha',
            propertyCount: 1,
            occupancyPct: 45.0,
            mtdNetPayout: 24500.0,
            ytdNetPayout: 98000.0,
            properties: [
              { id: 'p-1', name: 'Cliffhouse Alpha', slug: 'cliff-alpha', city: 'Lonavala', gstRegistered: true, published: true, roomCount: 2 },
            ],
            upcomingCheckIns: [],
          }),
        });
      });
      await page.route('**/api/v1/owner/calendar*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            propertyId: 'p-1',
            propertyName: 'Cliffhouse Alpha',
            month: new Date().toISOString().slice(0, 7),
            units: [
              { id: 'u-villa-1', propertyId: 'p-1', parentUnitId: null, name: 'Entire Cliffhouse', unitType: 'ENTIRE_VILLA', baseGuests: 4, maxGuests: 8, weekdayPrice: 12000, weekendPrice: 15000, extraGuestPrice: 1500, active: true },
            ],
            blocks: [],
            bookings: [],
          }),
        });
      });
      await page.route('**/api/v1/owner/blocks', async (route) => {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify([
            { id: 'blk-1', unitId: 'u-r1', unitName: 'Suite A1', startDate: '2028-05-20', endDate: '2028-05-22', blockType: 'OWNER_BLOCK', reason: 'Family trip', createdAt: new Date().toISOString() },
          ]),
        });
      });

      await page.goto('/partner/login');
      await page.getByTestId('login-tab-password').click();
      await page.getByTestId('login-email-input').fill('owner@test.in');
      await page.getByTestId('login-password-input').fill('Secret123!');
      await page.getByTestId('login-password-submit').click();

      await expect(page).toHaveURL(/\/owner\/dashboard/);
      await expect(page.getByTestId('owner-occupancy-pct')).toContainText('45');
      await expect(page.getByTestId('owner-mtd-payout')).toContainText(/24,?500/);

      await page.getByRole('link', { name: 'Calendar & Blocks' }).click();
      await expect(page).toHaveURL(/\/owner\/calendar/);
      await selectDateRangeInCalendar(page, 'owner-block-dates-btn', '2028-05-20', '2028-05-22');
      await page.getByTestId('owner-block-reason').fill('Family trip');
      await page.getByTestId('owner-block-submit').click();
      await expect(page.locator('body')).toContainText('Personal stay dates blocked');
    } finally {
      await context.close();
    }
  });

  test('caretaker ops PWA loads OTP roster, signed KYC URL, offline banner, and checkout completion on :4200', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.route('**/api/v1/public/config', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ onlinePaymentsEnabled: true, conciergeWhatsappNumber: '919800000000' }),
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
            accessToken: 'caretaker-jwt-e2e',
            user: { id: 'c-1', fullName: 'Caretaker One', email: null, phone: '+919800000010', role: 'CARETAKER' },
          }),
        });
      });
      await page.route('**/api/v1/ops/today*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            date: '2028-05-10',
            mealHeadcounts: { vegAdults: 2, nonVegAdults: 0, jainAdults: 0, children: 1, totalMealGuests: 3 },
            arrivals: [
              {
                bookingCode: 'HS-OPS1111',
                propertyId: 'p-1',
                propertyName: 'Cliffhouse Alpha',
                unitId: 'u-r1',
                unitName: 'Suite A1',
                guestName: 'Traveler One',
                guestPhone: '+919811111111',
                checkIn: '2028-05-10',
                checkOut: '2028-05-12',
                adults: 2,
                children: 1,
                pets: 0,
                mealPlanName: 'All Meals',
                status: 'CONFIRMED',
                kycCount: 1,
                verifiedKycCount: 0,
                kycRecords: [
                  { id: 'kyc-1', bookingId: 'b-1', guestName: 'Traveler One', idType: 'AADHAAR', foreignNational: false, verified: false, createdAt: new Date().toISOString() },
                ],
              },
            ],
            departures: [
              {
                bookingCode: 'HS-OPS1111',
                propertyId: 'p-1',
                propertyName: 'Cliffhouse Alpha',
                unitId: 'u-r1',
                unitName: 'Suite A1',
                guestName: 'Traveler One',
                guestPhone: '+919811111111',
                checkIn: '2028-05-08',
                checkOut: '2028-05-10',
                adults: 2,
                children: 1,
                pets: 0,
                mealPlanName: 'All Meals',
                status: 'CHECKED_IN',
                kycCount: 1,
                verifiedKycCount: 1,
                kycRecords: [],
              },
            ],
          }),
        });
      });
      await page.route('**/api/v1/ops/bookings/HS-OPS1111', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            bookingCode: 'HS-OPS1111',
            propertyId: 'p-1',
            propertyName: 'Cliffhouse Alpha',
            unitId: 'u-r1',
            unitName: 'Suite A1',
            guestName: 'Traveler One',
            guestPhone: '+919811111111',
            checkIn: '2028-05-10',
            checkOut: '2028-05-12',
            adults: 2,
            children: 1,
            pets: 0,
            mealPlanName: 'All Meals',
            status: 'CONFIRMED',
            kycRecords: [
              { id: 'kyc-1', bookingId: 'b-1', guestName: 'Traveler One', idType: 'AADHAAR', foreignNational: false, verified: false, createdAt: new Date().toISOString() },
            ],
          }),
        });
      });
      await page.route('**/api/v1/ops/kyc/kyc-1/signed-url', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            kycId: 'kyc-1',
            bookingCode: 'HS-OPS1111',
            url: 'https://r2-private.example/kyc-1?X-Amz-Expires=300',
            expiresInSeconds: 300,
            expiresAt: new Date(Date.now() + 300_000).toISOString(),
          }),
        });
      });
      await page.route('**/api/v1/ops/bookings/HS-OPS1111/checkout', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            bookingCode: 'HS-OPS1111',
            propertyId: 'p-1',
            propertyName: 'Cliffhouse Alpha',
            unitId: 'u-r1',
            unitName: 'Suite A1',
            guestName: 'Traveler One',
            guestPhone: '+919811111111',
            checkIn: '2028-05-10',
            checkOut: '2028-05-12',
            adults: 2,
            children: 1,
            pets: 0,
            mealPlanName: 'All Meals',
            status: 'COMPLETED',
            kycRecords: [],
          }),
        });
      });

      await page.goto('/partner/login');
      await page.getByTestId('login-tab-otp').click();
      await page.getByTestId('login-phone-input').fill('9800000010');
      await page.getByTestId('login-otp-submit').click();
      await page.getByTestId('login-otp-input').fill('123456');
      await page.getByTestId('login-otp-submit').click();

      await expect(page).toHaveURL(/\/ops\/today/);
      await expect(page.getByTestId('ops-meal-headcounts')).toContainText('3');
      await expect(page.getByTestId('ops-arrival-card')).toContainText('HS-OPS1111');

      await context.setOffline(true);
      await expect(page.getByTestId('ops-offline-banner')).toBeVisible();
      await context.setOffline(false);

      await page.getByTestId('ops-checkin-link').click();
      await expect(page).toHaveURL(/\/ops\/checkin\/HS-OPS1111/);
      await page.getByTestId('ops-kyc-signed-url-btn').click();
      await expect(page.getByTestId('ops-signed-url-box')).toContainText('Expires in 300s');

      await page.getByRole('link', { name: /Back to Today/i }).click();
      await expect(page).toHaveURL(/\/ops\/today/);
      await page.getByTestId('ops-checkout-link').click();
      await expect(page).toHaveURL(/\/ops\/checkout\/HS-OPS1111/);
      await page.getByTestId('ops-mark-checkout-btn').click();
      await expect(page.locator('body')).toContainText('Checkout completed');
    } finally {
      await context.close();
    }
  });

  test('admin console navigates /admin/properties, /admin/pricing, /admin/bookings, and /admin/finance on :4200', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.route('**/api/v1/public/config', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ onlinePaymentsEnabled: true, conciergeWhatsappNumber: '919800000000' }),
        });
      });
      await page.route('**/api/v1/auth/login', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            accessToken: 'admin-jwt-e2e',
            user: { id: 'a-1', fullName: 'Admin User', email: 'admin@test.in', phone: null, role: 'ADMIN' },
          }),
        });
      });
      await page.route(/\/api\/v1\/admin\/properties(\?.*)?$/, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            content: [
              { id: 'p-1', ownerId: 'o-1', name: 'Cliffhouse Alpha', slug: 'cliff-alpha', city: 'Lonavala', state: 'Maharashtra', address: 'Hill Rd', latitude: null, longitude: null, gstRegistered: true, gstin: '27ABCDE1234F1Z5', commissionPct: 20, securityDepositDefault: 5000, amenities: [], policies: {}, published: true, createdAt: new Date().toISOString() },
            ],
            totalElements: 1,
            totalPages: 1,
            size: 20,
            number: 0,
          }),
        });
      });
      await page.route('**/api/v1/admin/properties/p-1/*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/properties/p-1/units', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            { id: 'u-1', propertyId: 'p-1', parentUnitId: null, name: 'Suite A1', unitType: 'ROOM', baseGuests: 2, maxGuests: 3, weekdayPrice: 5000, weekendPrice: 6000, extraGuestPrice: 1000, active: true },
          ]),
        });
      });
      await page.route('**/api/v1/admin/units/u-1/pricing-overrides', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/coupons', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/tax-rules', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/bookings', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              bookingId: 'b-list-1',
              bookingCode: 'HS-LONGROW01',
              propertyId: 'p-1',
              propertyName: 'Cliffhouse Alpha Mountain View Sanctuary',
              unitId: 'u-1',
              unitName: 'Presidential Infinity Villa Suite',
              guestName: 'Aarav Kulkarni',
              guestPhone: '+919820012345',
              checkIn: '2028-06-10',
              checkOut: '2028-06-14',
              status: 'PENDING',
              source: 'WHATSAPP',
              holdTtlMinutes: 180,
              totalPayable: 45200,
              paymentLinkUrl: 'https://rzp.io/i/stub-wa-55555',
              expiresAt: new Date(Date.now() + 180 * 60_000).toISOString(),
              createdAt: new Date().toISOString(),
              offlinePaymentReference: null,
            },
          ]),
        });
      });
      await page.route('**/api/v1/admin/bookings/*/confirm-offline', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            bookingCode: 'HS-LONGROW01',
            status: 'CONFIRMED',
            source: 'WHATSAPP',
            propertyId: 'p-1',
            unitId: 'u-1',
            checkIn: '2028-06-10',
            checkOut: '2028-06-14',
            adults: 2,
            children: 0,
            totalPayable: 45200,
            securityDeposit: 5000,
            razorpayOrderId: null,
            expiresAt: null,
            invoiceNumber: 'INV/2028-29/00001',
          }),
        });
      });
      await page.route('**/api/v1/admin/bookings/manual', async (route) => {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            bookingId: 'b-wa-1',
            bookingCode: 'HS-WA55555',
            status: 'PENDING',
            source: 'WHATSAPP',
            holdTtlMinutes: 180,
            razorpayOrderId: 'order_wa_1',
            razorpayKeyId: 'rzp_test_stub',
            amountInPaise: 1620000,
            totalPayable: 16200,
            expiresAt: new Date(Date.now() + 180 * 60_000).toISOString(),
            paymentLinkUrl: 'https://rzp.io/i/stub-wa-55555',
          }),
        });
      });
      await page.route('**/api/v1/admin/finance/ledger*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/finance/invoices*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      });
      await page.route('**/api/v1/admin/finance/gstr8*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            month: '2028-05',
            totalTaxableSupplies: 10000,
            totalIgstTcs: 0,
            totalCgstTcs: 25,
            totalSgstTcs: 25,
            totalTcsDeducted: 50,
            rows: [],
          }),
        });
      });

      await page.goto('/partner/login');
      await page.getByTestId('login-tab-password').click();
      await page.getByTestId('login-email-input').fill('admin@test.in');
      await page.getByTestId('login-password-input').fill('Admin123!');
      await page.getByTestId('login-password-submit').click();

      await expect(page).toHaveURL(/\/admin\/properties/);
      await page.getByRole('link', { name: 'Pricing & Tax Rules' }).click();
      await expect(page).toHaveURL(/\/admin\/pricing/);
      await expect(page.getByTestId('override-submit-btn')).toBeVisible();

      await page.getByRole('link', { name: 'Bookings & WhatsApp' }).click();
      await expect(page).toHaveURL(/\/admin\/bookings/);

      await selectDateRangeInCalendar(page, 'manual-wa-dates-btn', '2028-06-10', '2028-06-12');
      await page.getByTestId('manual-wa-submit').click();
      await expect(page.getByTestId('manual-wa-payment-link')).toContainText('https://rzp.io/i/stub-wa-55555');

      await page.getByTestId('admin-confirm-offline-btn').first().click();
      await expect(page.getByTestId('confirm-offline-modal')).toBeVisible();
      await page.getByTestId('confirm-offline-ref-input').fill('UPI-UTR-887766');
      await page.getByTestId('confirm-offline-submit-btn').click();
      await expect(page.getByTestId('confirm-offline-modal')).toBeHidden();
      await expect(page.locator('body')).toContainText('confirmed offline (UPI-UTR-887766)');

      const bookingsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(bookingsOverflow).toBe(false);

      await page.getByRole('link', { name: 'Finance & GSTR-8' }).click();
      await expect(page).toHaveURL(/\/admin\/finance/);
      await page.getByRole('tab', { name: /Monthly GSTR-8/i }).click();
      await expect(page.getByTestId('gstr8-total-tcs')).toContainText('50');
    } finally {
      await context.close();
    }
  });
});
