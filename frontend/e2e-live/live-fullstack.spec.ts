import { createHash, createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const API_BASE = 'http://localhost:8080';

function readEnvValue(key: string, fallback: string): string {
  const envPath = path.resolve(process.cwd(), '..', '.env');
  if (!fs.existsSync(envPath)) {
    return fallback;
  }
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq > 0 && line.slice(0, eq).trim() === key) {
      return line.slice(eq + 1).trim();
    }
  }
  return fallback;
}

const WEBHOOK_SECRET = readEnvValue(
  'RAZORPAY_WEBHOOK_SECRET',
  'local-dev-razorpay-webhook-secret-0123456789',
);
const ADMIN_EMAIL = readEnvValue('BOOTSTRAP_ADMIN_EMAIL', 'admin@homestay.local');
const ADMIN_PASSWORD = readEnvValue('BOOTSTRAP_ADMIN_PASSWORD', 'AdminLocalDev!ChangeMe123');

function formatIstDate(offsetDays: number): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400 * 1000;
  const d = new Date(istMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatIstMonth(): string {
  return formatIstDate(0).slice(0, 7);
}

function resetOtpRedisKeys(normalizedPhone: string): void {
  execFileSync('docker', [
    'exec',
    'homestay-redis',
    'redis-cli',
    'DEL',
    `otp:code:${normalizedPhone}`,
    `otp:ratelimit:${normalizedPhone}`,
    `otp:attempts:${normalizedPhone}`,
  ]);
}

async function readOtpFromRedis(normalizedPhone: string): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    const val = execFileSync(
      'docker',
      ['exec', 'homestay-redis', 'redis-cli', 'GET', `otp:code:${normalizedPhone}`],
      { encoding: 'utf8' },
    ).trim();
    if (/^\d{6}$/.test(val)) {
      return val;
    }
    if (/^[a-f0-9]{64}$/i.test(val)) {
      const target = val.toLowerCase();
      for (let n = 0; n < 1_000_000; n += 1) {
        const candidate = String(n).padStart(6, '0');
        if (createHash('sha256').update(candidate).digest('hex') === target) {
          return candidate;
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for OTP in Redis for ${normalizedPhone}`);
}

// Minimal valid 1x1 RGB PNG (67 bytes) for live KYC & inspection uploads
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

interface StrictMonitor {
  assertClean: (contextLabel: string) => void;
}

function attachStrictMonitors(page: Page): StrictMonitor {
  const issues: string[] = [];
  const startedAt = new WeakMap<object, number>();

  page.on('console', (msg) => {
    const txt = msg.text();
    if (msg.type() === 'error') {
      issues.push(`console.error: ${txt}`);
    } else if (/NG05\d\d|hydration mismatch/i.test(txt)) {
      issues.push(`SSR hydration warning: ${txt}`);
    }
  });

  page.on('pageerror', (err) => {
    issues.push(`pageerror: ${err.message}`);
  });

  page.on('request', (req) => {
    startedAt.set(req, Date.now());
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText ?? 'unknown';
    const isCancelledRead =
      errText === 'net::ERR_ABORTED' &&
      (req.url().includes('/api/v1/properties') || req.url().includes('/api/v1/bookings/quote'));
    if (!isCancelledRead) {
      issues.push(`requestfailed: ${req.method()} ${req.url()} -> ${errText}`);
    }
  });

  page.on('response', (res) => {
    const req = res.request();
    const t0 = startedAt.get(req);
    const elapsedMs = t0 ? Date.now() - t0 : 0;
    if (res.status() >= 400) {
      issues.push(`HTTP ${res.status()}: ${req.method()} ${res.url()}`);
    }
    if (elapsedMs > 5000) {
      issues.push(`Slow request (${elapsedMs}ms > 5000ms): ${req.method()} ${res.url()}`);
    }
  });

  return {
    assertClean(contextLabel: string): void {
      expect(issues, `Strict browser monitor violations during [${contextLabel}]`).toEqual([]);
    },
  };
}

async function assertViewportAndImagesHealthy(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `Horizontal overflow at [${label}]: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
  ).toBeLessThanOrEqual(overflow.clientWidth);

  const brokenImages = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
          setTimeout(resolve, 4000);
        });
      }),
    );
    return imgs
      .filter((img) => {
        const style = window.getComputedStyle(img);
        return style.display !== 'none' && style.visibility !== 'hidden' && (!img.complete || img.naturalWidth === 0);
      })
      .map((img) => img.currentSrc || img.getAttribute('src') || 'unknown-img');
  });
  expect(brokenImages, `Broken images at [${label}]`).toEqual([]);
}

test.describe.serial('Live Full-Stack E2E Sweep (Desktop & Mobile)', () => {
  test('completes live Guest, Owner, Caretaker PWA, and Admin journeys with zero errors', async ({
    page,
    request,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile-chromium';
    const todayIst = formatIstDate(0);
    const checkOutTodayPlus2 = formatIstDate(2);
    const currentMonth = formatIstMonth();

    const desktopCandidates = [
      {
        citySlug: 'mukteshwar',
        cityName: 'Mukteshwar',
        villaSlug: 'nanda-skyglass-mukteshwar',
        villaTitle: 'Nanda Skyglass',
        filterTestId: 'filter-wifi-checkbox',
        hasPlatformGuestInvoice: true,
        ownerEmail: 'owner.mukteshwar@homestay.local',
        caretakerPhone: '+919711100205',
        guestPhone: '+919900010001',
        guestName: 'Rohan Sharma',
        blockStart: '2028-03-10',
        blockEnd: '2028-03-12',
        overrideStart: '2028-07-10',
        overrideEnd: '2028-07-12',
        waStart: '2028-08-10',
        waEnd: '2028-08-12',
      },
      {
        citySlug: 'rishikesh',
        cityName: 'Rishikesh',
        villaSlug: 'ganga-vanam-rishikesh',
        villaTitle: 'Ganga Vanam',
        filterTestId: 'filter-pool-checkbox',
        hasPlatformGuestInvoice: true,
        ownerEmail: 'owner.rishikesh@homestay.local',
        caretakerPhone: '+919711100203',
        guestPhone: '+919900010001',
        guestName: 'Rohan Sharma',
        blockStart: '2028-03-10',
        blockEnd: '2028-03-12',
        overrideStart: '2028-07-10',
        overrideEnd: '2028-07-12',
        waStart: '2028-08-10',
        waEnd: '2028-08-12',
      },
    ];
    const mobileCandidates = [
      {
        citySlug: 'jim-corbett',
        cityName: 'Jim Corbett',
        villaSlug: 'amrai-safari-jim-corbett',
        villaTitle: 'Amrai Safari',
        filterTestId: 'filter-pool-checkbox',
        hasPlatformGuestInvoice: false,
        ownerEmail: 'owner.corbett@homestay.local',
        caretakerPhone: '+919711100204',
        guestPhone: '+919900020002',
        guestName: 'Ananya Verma',
        blockStart: '2028-05-10',
        blockEnd: '2028-05-12',
        overrideStart: '2028-07-15',
        overrideEnd: '2028-07-17',
        waStart: '2028-09-10',
        waEnd: '2028-09-12',
      },
      {
        citySlug: 'nainital',
        cityName: 'Nainital',
        villaSlug: 'deodar-crest-nainital',
        villaTitle: 'Deodar Crest',
        filterTestId: 'filter-pet-checkbox',
        hasPlatformGuestInvoice: false,
        ownerEmail: 'owner.nainital@homestay.local',
        caretakerPhone: '+919711100201',
        guestPhone: '+919900020002',
        guestName: 'Ananya Verma',
        blockStart: '2028-05-10',
        blockEnd: '2028-05-12',
        overrideStart: '2028-07-15',
        overrideEnd: '2028-07-17',
        waStart: '2028-09-10',
        waEnd: '2028-09-12',
      },
      {
        citySlug: 'mussoorie',
        cityName: 'Mussoorie',
        villaSlug: 'cloudmist-manor-mussoorie',
        villaTitle: 'Cloudmist Manor',
        filterTestId: 'filter-pet-checkbox',
        hasPlatformGuestInvoice: false,
        ownerEmail: 'owner.mussoorie@homestay.local',
        caretakerPhone: '+919711100202',
        guestPhone: '+919900020002',
        guestName: 'Ananya Verma',
        blockStart: '2028-05-10',
        blockEnd: '2028-05-12',
        overrideStart: '2028-07-15',
        overrideEnd: '2028-07-17',
        waStart: '2028-09-10',
        waEnd: '2028-09-12',
      },
    ];

    const candidates = isMobile ? mobileCandidates : desktopCandidates;
    let scenario = candidates[0];
    for (const candidate of candidates) {
      const probe = await request.get(
        `${API_BASE}/api/v1/properties/${candidate.villaSlug}?checkIn=${todayIst}&checkOut=${checkOutTodayPlus2}&adults=2`,
      );
      if (probe.ok()) {
        const body = (await probe.json()) as {
          units: { id: string; unitType: string }[];
          availableUnitIds?: string[] | null;
        };
        const hasOpenRoom = body.units.some(
          (u) => u.unitType === 'ROOM' && (body.availableUnitIds ?? []).includes(u.id),
        );
        if (hasOpenRoom) {
          scenario = candidate;
          break;
        }
      }
    }

    resetOtpRedisKeys(scenario.guestPhone);
    resetOtpRedisKeys(scenario.caretakerPhone);

    const monitor = attachStrictMonitors(page);

    // -------------------------------------------------------------------------
    // 1. GUEST STOREFRONT (www SSR :4000) -> SEARCH -> FILTER -> QUOTE -> HOLD
    // -------------------------------------------------------------------------
    const ssrRes = await request.get(`http://localhost:4000/stays/${scenario.citySlug}`);
    expect(ssrRes.status()).toBe(200);
    const ssrHtml = await ssrRes.text();
    expect(ssrHtml).toContain('LodgingBusiness');
    expect(ssrHtml).toContain(scenario.cityName);

    await page.goto('http://localhost:4000/');
    await expect(page.getByTestId('search-city-input')).toBeVisible();
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} home`);

    await page.getByTestId('search-city-input').fill(scenario.cityName);
    await page.getByTestId('search-checkin-input').fill(todayIst);
    await page.getByTestId('search-checkout-input').fill(checkOutTodayPlus2);
    await page.getByTestId('search-adults-input').fill('2');
    await page.getByTestId('search-submit-btn').click();

    await expect(page).toHaveURL(new RegExp(`/stays/${scenario.citySlug}`));
    await expect(page.locator(`a[href*="/villa/${scenario.villaSlug}"]`)).toBeVisible();
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} stays`);

    // Filter with amenity checkbox + apply
    await page.getByTestId(scenario.filterTestId).check();
    await page.getByTestId('filter-apply-btn').click();
    await expect(page.locator(`a[href*="/villa/${scenario.villaSlug}"]`)).toBeVisible();

    await page.locator(`a[href*="/villa/${scenario.villaSlug}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/villa/${scenario.villaSlug}`));
    await expect(page.locator('h1')).toContainText(scenario.villaTitle);
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} pdp`);

    // Verify capacity indicator when exceeding suite maxGuests, then lower back to 2 to unlock a suite dynamically
    const firstRoomAny = page.locator('[data-testid^="unit-option-room-"]').first();
    const roomSummaryText = (await firstRoomAny.textContent()) ?? '';
    const maxMatch = /\(max (\d+)\)/i.exec(roomSummaryText);
    const overCapacity = String((maxMatch ? Number(maxMatch[1]) : 3) + 1);
    await page.getByTestId('pdp-adults-input').fill(overCapacity);
    await expect(firstRoomAny).toContainText(/Fits up to \d+ guests/);
    await page.getByTestId('pdp-adults-input').fill('2');

    // Select first enabled ROOM unit on live availability grid
    const enabledRoomBtn = page.locator('[data-testid^="unit-option-room-"]:not([disabled])').first();
    await expect(enabledRoomBtn).toBeVisible();
    const roomTestId = await enabledRoomBtn.getAttribute('data-testid');
    expect(roomTestId).toBeTruthy();
    const selectedUnitId = roomTestId!.replace('unit-option-room-', '');
    await enabledRoomBtn.click();

    // Select first Meal Plan if present and apply coupon UTTARAKHAND10
    const mealSelect = page.getByTestId('meal-plan-toggle');
    if ((await mealSelect.count()) > 0) {
      await mealSelect.selectOption({ index: 1 });
      await page.getByTestId('pdp-veg-adults').fill('2');
    }
    await page.getByTestId('coupon-code-input').fill('UTTARAKHAND10');
    await page.getByTestId('coupon-apply-btn').click();
    await expect(page.getByTestId('quote-breakdown')).toContainText('₹');

    // Reserve (mobile sticky vs desktop card)
    const mobileReserve = page.getByTestId('mobile-reserve-btn');
    if (isMobile && (await mobileReserve.isVisible())) {
      await mobileReserve.click();
    } else {
      await page.getByTestId('proceed-to-pay-btn').click();
    }
    await expect(page).toHaveURL(/\/checkout\/new/);
    await expect(page.getByTestId('checkout-price-summary')).toContainText('₹');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} checkout`);

    // Live Guest OTP login inside Checkout
    await page.getByTestId('checkout-phone-input').fill(scenario.guestPhone);
    await page.getByTestId('checkout-send-otp-btn').click();
    await expect(page.getByTestId('checkout-otp-input')).toBeVisible();
    const guestOtp = await readOtpFromRedis(scenario.guestPhone);
    await page.getByTestId('checkout-otp-input').fill(guestOtp);
    await page.getByTestId('checkout-verify-otp-btn').click();

    const payBtn = page.getByTestId('proceed-to-pay-btn');
    await expect(payBtn).toBeEnabled();

    // Rapid double click -> verify single Idempotency-Key POST /api/v1/bookings/hold succeeds (201)
    let holdCallCount = 0;
    const onHoldReq = (req: { url: () => string; method: () => string }) => {
      if (req.url().endsWith('/api/v1/bookings/hold') && req.method() === 'POST') {
        holdCallCount += 1;
      }
    };
    page.on('request', onHoldReq);
    const holdResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/bookings/hold') && res.request().method() === 'POST',
    );
    await payBtn.dblclick();
    const holdRes = await holdResPromise;
    page.off('request', onHoldReq);
    expect(holdRes.status()).toBe(201);
    expect(holdCallCount).toBe(1);
    const holdPayload = (await holdRes.json()) as {
      bookingCode: string;
      razorpayOrderId: string;
      amountInPaise: number;
    };
    const bookingCode = holdPayload.bookingCode;
    expect(bookingCode).toBeTruthy();

    await expect(page.getByTestId('hold-countdown-timer')).toBeVisible();
    await page.getByTestId('pay-now-confirm-btn').click();

    await expect(page).toHaveURL(new RegExp(`/bookings/${bookingCode}`));
    await expect(page.getByTestId('booking-pending-banner')).toBeVisible();

    // Sign genuine HMAC-SHA256 payment.captured Razorpay webhook -> watch poll transition to CONFIRMED
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: `pay_live_${Date.now()}_${isMobile ? 'm' : 'd'}`,
            order_id: holdPayload.razorpayOrderId,
            amount: holdPayload.amountInPaise,
            currency: 'INR',
          },
        },
      },
    });
    const webhookSig = createHmac('sha256', WEBHOOK_SECRET).update(webhookBody).digest('hex');
    const hookRes = await request.post(`${API_BASE}/api/v1/webhooks/razorpay`, {
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': webhookSig,
      },
      data: webhookBody,
    });
    expect(hookRes.status()).toBe(200);

    await expect(page.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 12_000 });
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} booking-confirmed`);

    // Download Invoice PDF (Section 9(5)) or verify Section 52 note, then upload real Guest KYC photo
    if (scenario.hasPlatformGuestInvoice) {
      const invoiceResPromise = page.waitForResponse(
        (res) => res.url().includes(`/api/v1/bookings/${bookingCode}/invoice`),
      );
      await page.getByTestId('download-invoice-btn').click();
      const invoiceRes = await invoiceResPromise;
      expect(invoiceRes.status()).toBe(200);
      expect(invoiceRes.headers()['content-type']).toContain('application/pdf');
    } else {
      await expect(page.getByTestId('section52-invoice-note')).toBeVisible();
    }

    await page.getByTestId('kyc-guest-name-input').fill(scenario.guestName);
    await page.getByTestId('kyc-id-type-select').selectOption('AADHAAR');
    await page.getByTestId('kyc-file-input').setInputFiles({
      name: 'guest-id.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });
    await page.getByTestId('kyc-submit-btn').click();
    await expect(page.getByTestId('kyc-success-banner')).toBeVisible();

    // -------------------------------------------------------------------------
    // 2. HOMEOWNER PORTAL (:4002) -> DASHBOARD -> BLOCK DATES -> VERIFY SEARCH -> PAYOUTS PDF
    // -------------------------------------------------------------------------
    await page.goto('http://localhost:4002/login');
    await page.getByTestId('owner-login-email').fill(scenario.ownerEmail);
    await page.getByTestId('owner-login-password').fill(ADMIN_PASSWORD);
    await page.getByTestId('owner-login-submit').click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId('owner-occupancy-pct')).toBeVisible();
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} owner-dashboard`);

    // Reload to verify SameSite=Strict refresh cookie persistence
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByTestId('owner-occupancy-pct')).toBeVisible();

    await page.goto('http://localhost:4002/calendar');
    await expect(page.getByTestId('owner-cal-weekdays')).toBeVisible();
    await page.getByTestId('owner-block-unit').selectOption(selectedUnitId);
    await page.getByTestId('owner-block-start').fill(scenario.blockStart);
    await page.getByTestId('owner-block-end').fill(scenario.blockEnd);
    await page.getByTestId('owner-block-reason').fill('Owner Retreat E2E');
    await page.getByTestId('owner-block-submit').click();
    await expect(page.getByTestId('owner-unblock-btn').first()).toBeVisible();

    // Cross-portal invariant check: Blocked room must now be disabled on live Storefront PDP
    await page.goto(
      `http://localhost:4000/villa/${scenario.villaSlug}?checkIn=${scenario.blockStart}&checkOut=${scenario.blockEnd}&adults=2`,
    );
    await expect(page.getByTestId(`unit-option-room-${selectedUnitId}`)).toBeDisabled();
    await page.waitForLoadState('networkidle');

    // Unblock on owner calendar so seed inventory stays clean & verify Payouts PDF
    await page.goto('http://localhost:4002/calendar');
    await page.locator('#cal-month-input').fill(scenario.blockStart.slice(0, 7));
    await expect(page.getByTestId('owner-unblock-btn').first()).toBeVisible();
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/owner/blocks/') && res.request().method() === 'DELETE'),
      page.getByTestId('owner-unblock-btn').first().click(),
    ]);
    await page.waitForLoadState('networkidle');

    await page.goto('http://localhost:4002/payouts');
    await expect(page.getByTestId('owner-net-total')).toContainText('₹');
    const ownerPdfPromise = page.waitForResponse((res) =>
      res.url().includes('/api/v1/owner/payouts/export-pdf'),
    );
    await page.getByTestId('owner-payout-pdf-btn').click();
    const ownerPdfRes = await ownerPdfPromise;
    expect(ownerPdfRes.status()).toBe(200);
    expect(ownerPdfRes.headers()['content-type']).toContain('application/pdf');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} owner-payouts`);

    // -------------------------------------------------------------------------
    // 3. CARETAKER OPS PWA (:4003) -> OTP LOGIN -> TODAY -> SIGNED KYC -> CHECKIN -> CHECKOUT
    // -------------------------------------------------------------------------
    await page.goto('http://localhost:4003/login');
    await page.getByTestId('ops-login-phone').fill(scenario.caretakerPhone);
    await page.getByTestId('ops-login-submit').click();
    await expect(page.getByTestId('ops-login-otp')).toBeVisible();
    const caretakerOtp = await readOtpFromRedis(scenario.caretakerPhone);
    await page.getByTestId('ops-login-otp').fill(caretakerOtp);
    await page.getByTestId('ops-login-submit').click();

    await expect(page).toHaveURL(/\/today/);
    await expect(page.getByTestId('ops-meal-headcounts')).toBeVisible();
    const arrivalCheckinLink = page.locator(
      `a[data-testid="ops-checkin-link"][href*="${bookingCode}"]`,
    );
    await expect(arrivalCheckinLink).toBeVisible();
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} ops-today`);

    await arrivalCheckinLink.click();
    await expect(page).toHaveURL(new RegExp(`/checkin/${bookingCode}`));
    await page.getByTestId('ops-kyc-signed-url-btn').first().click();
    await expect(page.getByTestId('ops-signed-url-box')).toBeVisible();
    await page.getByTestId('ops-kyc-verify-btn').first().click();
    await page.getByTestId('ops-mark-checkin-btn').click();
    await expect(page.locator('body')).toContainText('CHECKED_IN');

    await page.goto(`http://localhost:4003/checkout/${bookingCode}`);
    await page.locator('#ops-insp-photo').setInputFiles({
      name: 'room-inspection.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });
    const inspUploadPromise = page.waitForResponse((res) =>
      res.url().includes(`/api/v1/ops/bookings/${bookingCode}/inspection-photo`),
    );
    await page.getByRole('button', { name: 'Upload Inspection Photo' }).click();
    expect((await inspUploadPromise).status()).toBe(201);

    await expect(page.getByTestId('ops-insp-signed-url-btn').first()).toBeVisible();
    await page.getByTestId('ops-insp-signed-url-btn').first().click();
    await expect(page.getByTestId('ops-insp-signed-url-box')).toBeVisible();

    await page.getByTestId('ops-mark-checkout-btn').click();
    await expect(page.locator('body')).toContainText('COMPLETED');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} ops-checkout`);

    // -------------------------------------------------------------------------
    // 4. ADMIN CONSOLE (:4001) -> OVERRIDES -> WHATSAPP HOLD -> CANCEL -> GSTR-8 & PDF
    // -------------------------------------------------------------------------
    await page.goto('http://localhost:4001/login');
    await page.getByTestId('admin-login-email').fill(ADMIN_EMAIL);
    await page.getByTestId('admin-login-password').fill(ADMIN_PASSWORD);
    await page.getByTestId('admin-login-submit').click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.waitForLoadState('networkidle');
    await page.reload();
    await expect(page).toHaveURL(/\/onboarding/);
    await page.waitForLoadState('networkidle');

    await page.getByRole('tab', { name: /Units, Overrides/i }).click();
    await expect(page.getByTestId('override-unit-select')).toBeVisible();
    await page.locator('#ov-start').fill(scenario.overrideStart);
    await page.locator('#ov-end').fill(scenario.overrideEnd);
    await page.locator('#ov-price').fill('11500');
    await page.locator('#ov-min').fill('2');
    await page.locator('#ov-label').fill('Live E2E Override');
    const overrideCreatePromise = page.waitForResponse(
      (res) => res.url().endsWith('/pricing-overrides') && res.request().method() === 'POST',
    );
    await page.getByTestId('override-submit-btn').click();
    expect((await overrideCreatePromise).status()).toBe(201);

    const overrideRow = page.locator('div.rounded.border', { hasText: 'Live E2E Override' }).filter({
      has: page.getByRole('button', { name: 'Delete' }),
    }).first();
    await expect(overrideRow).toBeVisible();
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/v1/admin/pricing-overrides/') && res.request().method() === 'DELETE'),
      overrideRow.getByRole('button', { name: 'Delete' }).click(),
    ]);
    await page.waitForLoadState('networkidle');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} admin-onboarding`);

    await page.goto('http://localhost:4001/bookings');
    await expect(page.getByTestId('manual-wa-submit')).toBeEnabled();
    await page.getByTestId('manual-wa-phone').fill(scenario.guestPhone);
    await page.locator('#wa-name').fill('WhatsApp Concierge Guest');
    await page.getByTestId('manual-wa-checkin').fill(scenario.waStart);
    await page.getByTestId('manual-wa-checkout').fill(scenario.waEnd);
    await page.getByTestId('manual-wa-ttl').fill('120');
    const waHoldPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/admin/bookings/manual') && res.request().method() === 'POST',
    );
    await page.getByTestId('manual-wa-submit').click();
    const waHoldRes = await waHoldPromise;
    expect(waHoldRes.status()).toBe(201);
    const waData = (await waHoldRes.json()) as { bookingCode: string };
    await expect(page.getByTestId('manual-wa-payment-link')).toBeVisible();

    // Cancel that manual WA hold via inline confirm modal to leave dates clean
    const waRow = page.locator('tr', { hasText: waData.bookingCode }).filter({
      has: page.getByTestId('admin-cancel-booking-btn'),
    }).first();
    await expect(waRow).toBeVisible();
    await waRow.getByTestId('admin-cancel-booking-btn').click();
    await expect(page.getByTestId('cancel-confirm-modal')).toBeVisible();
    await Promise.all([
      page.waitForResponse((res) => res.url().includes(`/api/v1/admin/bookings/${waData.bookingCode}/cancel`) && res.request().method() === 'POST'),
      page.getByTestId('confirm-cancel-btn').click(),
    ]);
    await page.waitForLoadState('networkidle');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} admin-bookings`);

    await page.goto('http://localhost:4001/finance');
    await page.locator('#fin-month').fill(currentMonth);
    await page.locator('#fin-month').dispatchEvent('change');

    await page.getByRole('tab', { name: /Monthly GSTR-8/i }).click();
    await expect(page.getByTestId('gstr8-total-tcs')).toContainText('₹');
    const gstrCsvPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/admin/finance/gstr8') && res.url().includes('format=csv'),
    );
    await page.getByTestId('gstr8-csv-btn').click();
    expect((await gstrCsvPromise).status()).toBe(200);
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} admin-finance-gstr8`);

    await page.getByRole('tab', { name: /Sequential FY Invoices/i }).click();
    const invPdfPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/admin/finance/invoices/') && res.url().endsWith('/pdf'),
    );
    await page.getByTestId('admin-invoice-pdf-btn').first().click();
    const adminInvRes = await invPdfPromise;
    expect(adminInvRes.status()).toBe(200);
    expect(adminInvRes.headers()['content-type']).toContain('application/pdf');
    await assertViewportAndImagesHealthy(page, `${testInfo.project.name} admin-finance-invoices`);

    monitor.assertClean(testInfo.project.name);
  });
});
