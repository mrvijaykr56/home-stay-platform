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

async function selectLuxuryOption(
  page: Page,
  triggerTestId: string,
  target: { index?: number; label?: string | RegExp; value?: string },
): Promise<void> {
  await page.getByTestId(triggerTestId).click();
  const listbox = page.getByTestId(`${triggerTestId}-listbox`);
  await expect(listbox).toBeVisible();
  if (target.value !== undefined) {
    await listbox.locator(`[data-select-value="${target.value}"]`).click();
  } else if (target.label !== undefined) {
    await listbox.getByRole('option', { name: target.label }).first().click();
  } else {
    await listbox.getByRole('option').nth(target.index ?? 0).click();
  }
}

async function selectLuxuryMonth(page: Page, triggerTestId: string, yyyyMm: string): Promise<void> {
  const targetYear = Number(yyyyMm.slice(0, 4));
  await page.getByTestId(triggerTestId).click();
  const yearLabel = page.getByTestId(`${triggerTestId}-year`);
  await expect(yearLabel).toBeVisible();
  const prevBtn = page.getByRole('button', { name: 'Previous year' });
  const nextBtn = page.getByRole('button', { name: 'Next year' });
  for (let i = 0; i < 15; i += 1) {
    const displayedYear = Number(((await yearLabel.textContent()) ?? '').trim());
    if (displayedYear === targetYear) {
      break;
    }
    if (displayedYear > targetYear) {
      await prevBtn.click();
      await expect(yearLabel).toHaveText(String(displayedYear - 1));
    } else {
      await nextBtn.click();
      await expect(yearLabel).toHaveText(String(displayedYear + 1));
    }
  }
  await expect(yearLabel).toHaveText(String(targetYear));
  await page.getByTestId(`${triggerTestId}-m-${yyyyMm}`).click();
}

function clearSyntheticE2eBlocksForDate(checkIn: string, checkOut: string): void {
  const sql = `DELETE FROM availability_blocks ab USING bookings b, users u WHERE ab.booking_id = b.id AND b.guest_id = u.id AND u.phone IN ('+919900010001', '+919900020002') AND ab.stay_dates && daterange('${checkIn}', '${checkOut}', '[)');`;
  execFileSync('docker', ['exec', 'homestay-postgres', 'psql', '-U', 'homestay', '-d', 'homestay', '-c', sql]);
}

function cleanupLiveFullstackArtifacts(guestPhone: string, todayIso: string): void {
  const sql = `
    DELETE FROM availability_blocks WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    DELETE FROM guest_kyc WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    DELETE FROM booking_inspection_photos WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    DELETE FROM booking_refunds WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    DELETE FROM invoices WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    ALTER TABLE payout_ledger DISABLE TRIGGER ALL;
    DELETE FROM payout_ledger WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    ALTER TABLE payout_ledger ENABLE TRIGGER ALL;
    DELETE FROM outbox_events WHERE aggregate_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone = '${guestPhone}');
    DELETE FROM bookings WHERE guest_id IN (SELECT id FROM users WHERE phone = '${guestPhone}');
    DELETE FROM pricing_overrides WHERE label = 'Live E2E Override';
    DELETE FROM shared_shortlists WHERE title LIKE '%Family & Group Shortlist%';
  `;
  execFileSync('docker', ['exec', 'homestay-postgres', 'psql', '-U', 'homestay', '-d', 'homestay', '-c', sql]);
  const keysRaw = execFileSync(
    'docker',
    ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', `lock:unit:*:${todayIso}*`],
    { encoding: 'utf8' },
  ).trim();
  const keys = keysRaw.split(/\r?\n/).map((k) => k.trim()).filter(Boolean);
  if (keys.length > 0) {
    execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', 'DEL', ...keys]);
  }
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

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

interface StrictMonitor {
  assertClean: (contextLabel: string) => void;
}

function attachStrictMonitors(page: Page, roleLabel: string): StrictMonitor {
  const issues: string[] = [];
  const startedAt = new WeakMap<object, number>();
  let isMainNavigating = false;

  page.on('console', (msg) => {
    const txt = msg.text();
    if (msg.type() === 'error') {
      issues.push(`[${roleLabel}] console.error: ${txt}`);
    } else if (/NG05\d\d|hydration mismatch/i.test(txt)) {
      issues.push(`[${roleLabel}] SSR hydration warning: ${txt}`);
    }
  });

  page.on('pageerror', (err) => {
    issues.push(`[${roleLabel}] pageerror: ${err.message}`);
  });

  page.on('domcontentloaded', () => {
    isMainNavigating = false;
  });

  page.on('request', (req) => {
    startedAt.set(req, Date.now());
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      isMainNavigating = true;
    }
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText ?? 'unknown';
    const isMediaStreamAbort = req.resourceType() === 'media' || /\.(mp4|webm)(\?|$)/i.test(req.url());
    const isNavigatingMediaAssetAbort =
      isMainNavigating &&
      (req.resourceType() === 'image' || req.resourceType() === 'font') &&
      req.url().includes('/media/');
    const isCancelledRead =
      (errText === 'net::ERR_ABORTED' || /cancelled|aborted/i.test(errText)) &&
      (isMediaStreamAbort ||
        isNavigatingMediaAssetAbort ||
        req.url().includes('/api/v1/bookings/quote') ||
        (req.method() === 'GET' &&
          (req.url().includes('/api/v1/properties') ||
            req.url().includes('/api/v1/owner/calendar') ||
            req.url().includes('/api/v1/owner/payouts') ||
            req.url().includes('/api/v1/admin/finance/') ||
            req.url().endsWith('/events'))));
    if (!isCancelledRead) {
      issues.push(`[${roleLabel}] requestfailed: ${req.method()} ${req.url()} -> ${errText}`);
    }
  });

  page.on('response', (res) => {
    const req = res.request();
    const t0 = startedAt.get(req);
    const elapsedMs = t0 ? Date.now() - t0 : 0;
    if (res.status() >= 400) {
      issues.push(`[${roleLabel}] HTTP ${res.status()}: ${req.method()} ${req.url()}`);
    }
    if (elapsedMs > 5000) {
      issues.push(`[${roleLabel}] Slow request (${elapsedMs}ms > 5000ms): ${req.method()} ${req.url()}`);
    }
  });

  return {
    assertClean(contextLabel: string): void {
      expect(issues, `Strict browser monitor violations during [${contextLabel}:${roleLabel}]`).toEqual([]);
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
    const prevY = window.scrollY;
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    for (const img of imgs) {
      if (img.loading === 'lazy' && (!img.complete || img.naturalWidth === 0)) {
        img.scrollIntoView({ behavior: 'instant', block: 'center' });
      }
      if (!img.complete || img.naturalWidth === 0) {
        await new Promise<void>((resolve) => {
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
          setTimeout(resolve, 4000);
        });
      }
    }
    window.scrollTo(0, prevY);
    return imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.currentSrc || img.getAttribute('src') || 'unknown-img');
  });
  expect(brokenImages, `Broken images at [${label}]`).toEqual([]);
}

test.describe.serial('Unified Single-Port Live E2E Sweep (Desktop & Mobile)', () => {
  test('completes live multi-context Guest, Owner, Caretaker PWA, and Admin journeys on http://localhost:4200', async ({
    browser,
    request,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile-chromium';
    const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const contextOptions = isMobile
      ? { viewport, hasTouch: true, isMobile: true }
      : { viewport };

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
    let foundOpen = false;
    for (let attempt = 0; attempt < 2 && !foundOpen; attempt += 1) {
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
            foundOpen = true;
            break;
          }
        }
      }
      if (!foundOpen && attempt === 0) {
        clearSyntheticE2eBlocksForDate(todayIst, checkOutTodayPlus2);
      }
    }
    expect(foundOpen, `No open candidate room for ${todayIst}..${checkOutTodayPlus2}`).toBe(true);

    resetOtpRedisKeys(scenario.guestPhone);
    resetOtpRedisKeys(scenario.caretakerPhone);

    const guestCtx = await browser.newContext(contextOptions);
    const ownerCtx = await browser.newContext(contextOptions);
    const opsCtx = await browser.newContext(contextOptions);
    const adminCtx = await browser.newContext(contextOptions);

    const guestPage = await guestCtx.newPage();
    const ownerPage = await ownerCtx.newPage();
    const opsPage = await opsCtx.newPage();
    const adminPage = await adminCtx.newPage();

    const guestMonitor = attachStrictMonitors(guestPage, 'guest');
    const ownerMonitor = attachStrictMonitors(ownerPage, 'owner');
    const opsMonitor = attachStrictMonitors(opsPage, 'ops');
    const adminMonitor = attachStrictMonitors(adminPage, 'admin');

    try {
      // -----------------------------------------------------------------------
      // 1. GUEST STOREFRONT (SSR :4200) -> SEARCH -> QUOTE -> HOLD -> KYC + RBAC
      // -----------------------------------------------------------------------
      const ssrRes = await request.get(`http://localhost:4200/stays/${scenario.citySlug}`);
      expect(ssrRes.status()).toBe(200);
      const ssrHtml = await ssrRes.text();
      expect(ssrHtml).toContain('LodgingBusiness');
      expect(ssrHtml).toContain(scenario.cityName);

      // Verify unauthenticated access to protected portals redirects cleanly to /partner/login?returnUrl=...
      await guestPage.goto('http://localhost:4200/admin/properties');
      await expect(guestPage).toHaveURL(/\/partner\/login\?returnUrl=%2Fadmin%2Fproperties/);

      await guestPage.goto('http://localhost:4200/');
      await expect(guestPage.getByTestId('search-city-input')).toBeVisible();
      await assertViewportAndImagesHealthy(guestPage, `${testInfo.project.name} home`);

      await guestPage.getByTestId('search-city-input').fill(scenario.cityName);
      await selectDateRangeInCalendar(guestPage, 'search-open-calendar-btn', todayIst, checkOutTodayPlus2);
      await guestPage.getByTestId('search-adults-input').fill('2');
      await guestPage.getByTestId('search-submit-btn').click();

      await expect(guestPage).toHaveURL(new RegExp(`/stays/${scenario.citySlug}`));
      await expect(guestPage.locator(`a[href*="/villa/${scenario.villaSlug}"]`).first()).toBeVisible();
      await expect(guestPage.getByTestId('card-per-guest-split').first()).toBeVisible();
      await guestPage.getByTestId('stays-map-toggle').click();
      await expect(guestPage.getByTestId('stays-map-panel')).toBeVisible();
      await expect(guestPage.getByTestId('stays-interactive-map')).toBeVisible();
      await expect(guestPage.getByTestId(`map-pin-${scenario.villaSlug}`)).toBeVisible();
      await Promise.all([
        guestPage.waitForResponse((res) => res.url().includes('/api/v1/properties') && res.url().includes('minLat=') && res.status() === 200),
        guestPage.getByTestId('map-search-area-btn').click(),
      ]);
      await guestPage.getByTestId('map-clear-bounds-btn').click();
      await guestPage.getByTestId('stays-map-toggle').click();
      await assertViewportAndImagesHealthy(guestPage, `${testInfo.project.name} stays`);

      await guestPage.getByTestId(scenario.filterTestId).check();
      await guestPage.getByTestId('filter-apply-btn').click();
      await expect(guestPage.locator(`a[href*="/villa/${scenario.villaSlug}"]`).first()).toBeVisible();

      await guestPage.locator(`a[href*="/villa/${scenario.villaSlug}"]`).first().click();
      await expect(guestPage).toHaveURL(new RegExp(`/villa/${scenario.villaSlug}`));
      await expect(guestPage.locator('h1')).toContainText(scenario.villaTitle);
      await expect(guestPage.getByTestId('pdp-altitude-badge')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-rating-badge')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-reviews-section')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-transparency-grid')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-travel-time')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-cancellation-timeline')).toBeVisible();
      await expect(guestPage.getByTestId('pdp-per-person-split')).toBeVisible();
      await guestPage.getByTestId('pdp-open-calendar-btn').click();
      await expect(guestPage.getByTestId('availability-calendar-modal')).toBeVisible();
      await guestPage.getByTestId('calendar-close-btn').click();
      await expect(guestPage.getByTestId('availability-calendar-modal')).toBeHidden();
      await guestPage.getByTestId('pdp-create-shortlist-btn').click();
      await expect(guestPage).toHaveURL(/\/shortlist\//);
      await expect(guestPage.getByTestId(`shortlist-votes-${scenario.villaSlug}`)).toContainText('0 votes');
      await guestPage.getByTestId(`shortlist-vote-btn-${scenario.villaSlug}`).click();
      await expect(guestPage.getByTestId(`shortlist-votes-${scenario.villaSlug}`)).toContainText('1 vote');
      await guestPage.goBack();
      await expect(guestPage).toHaveURL(new RegExp(`/villa/${scenario.villaSlug}`));
      await expect(guestPage.getByTestId('pdp-view-all-photos-btn')).toBeVisible();
      await guestPage.getByTestId('pdp-view-all-photos-btn').click();
      await expect(guestPage.getByTestId('pdp-lightbox-modal')).toBeVisible();
      await guestPage.getByTestId('lightbox-close-btn').click();
      await expect(guestPage.getByTestId('pdp-lightbox-modal')).toBeHidden();
      await assertViewportAndImagesHealthy(guestPage, `${testInfo.project.name} pdp`);

      const firstRoomAny = guestPage.locator('[data-testid^="unit-option-room-"]').first();
      const roomSummaryText = (await firstRoomAny.textContent()) ?? '';
      const maxMatch = /\(max (\d+)\)/i.exec(roomSummaryText);
      const overCapacity = String((maxMatch ? Number(maxMatch[1]) : 3) + 1);
      await guestPage.getByTestId('pdp-adults-input').fill(overCapacity);
      await expect(firstRoomAny).toContainText(/Fits up to \d+ guests/);
      await guestPage.getByTestId('pdp-adults-input').fill('2');

      const enabledRoomBtn = guestPage.locator('[data-testid^="unit-option-room-"]:not([disabled])').first();
      await expect(enabledRoomBtn).toBeVisible();
      const roomTestId = await enabledRoomBtn.getAttribute('data-testid');
      expect(roomTestId).toBeTruthy();
      const selectedUnitId = roomTestId!.replace('unit-option-room-', '');
      await enabledRoomBtn.click();

      await guestPage.getByTestId('meal-plan-toggle').click();
      const mealListbox = guestPage.getByTestId('meal-plan-toggle-listbox');
      const mealOpts = mealListbox.getByRole('option');
      if ((await mealOpts.count()) > 1) {
        await mealOpts.nth(1).click();
        await guestPage.getByTestId('pdp-veg-adults').fill('2');
      } else {
        await guestPage.keyboard.press('Escape');
      }
      await guestPage.getByTestId('coupon-code-input').fill('HILLS10');
      await guestPage.getByTestId('coupon-apply-btn').click();
      await expect(guestPage.getByTestId('quote-breakdown')).toContainText('₹');
      await expect(guestPage.getByTestId('quote-breakdown')).toContainText('HILLS10');

      const mobileReserve = guestPage.getByTestId('mobile-reserve-btn');
      if (isMobile && (await mobileReserve.isVisible())) {
        await mobileReserve.click();
      } else {
        await guestPage.getByTestId('proceed-to-pay-btn').click();
      }
      await expect(guestPage).toHaveURL(/\/checkout\/new/);
      await expect(guestPage.getByTestId('checkout-price-summary')).toContainText('₹');
      await assertViewportAndImagesHealthy(guestPage, `${testInfo.project.name} checkout`);

      await guestPage.getByTestId('checkout-phone-input').fill(scenario.guestPhone);
      await guestPage.getByTestId('checkout-send-otp-btn').click();
      await expect(guestPage.getByTestId('checkout-otp-input')).toBeVisible();
      const guestOtp = await readOtpFromRedis(scenario.guestPhone);
      await guestPage.getByTestId('checkout-otp-input').fill(guestOtp);
      await guestPage.getByTestId('checkout-verify-otp-btn').click();

      // Verify GUEST cannot enter /admin, /owner, or /ops
      const payBtn = guestPage.getByTestId('proceed-to-pay-btn');
      await expect(payBtn).toBeEnabled();

      let holdCallCount = 0;
      const onHoldReq = (req: { url: () => string; method: () => string }) => {
        if (req.url().endsWith('/api/v1/bookings/hold') && req.method() === 'POST') {
          holdCallCount += 1;
        }
      };
      guestPage.on('request', onHoldReq);
      const holdResPromise = guestPage.waitForResponse(
        (res) => res.url().endsWith('/api/v1/bookings/hold') && res.request().method() === 'POST',
      );
      await payBtn.dblclick();
      const holdRes = await holdResPromise;
      guestPage.off('request', onHoldReq);
      expect(holdRes.status()).toBe(201);
      expect(holdCallCount).toBe(1);
      const holdPayload = (await holdRes.json()) as {
        bookingCode: string;
        razorpayOrderId: string;
        amountInPaise: number;
      };
      const bookingCode = holdPayload.bookingCode;
      expect(bookingCode).toBeTruthy();

      await expect(guestPage.getByTestId('hold-countdown-timer')).toBeVisible();
      await expect(guestPage.getByTestId('dev-simulate-payment-btn')).toBeVisible();

      if (isMobile) {
        const simPromise = guestPage.waitForResponse(
          (res) =>
            res.url().includes('/api/v1/dev/payments/simulate-success') &&
            res.request().method() === 'POST',
        );
        await guestPage.getByTestId('dev-simulate-payment-btn').click();
        expect((await simPromise).status()).toBe(200);
        await expect(guestPage).toHaveURL(new RegExp(`/bookings/${bookingCode}`));
      } else {
        await guestPage.getByTestId('pay-now-confirm-btn').click();

        await expect(guestPage).toHaveURL(new RegExp(`/bookings/${bookingCode}`));
        await expect(guestPage.getByTestId('booking-pending-banner')).toBeVisible();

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
      }

      await expect(guestPage.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 12_000 });
      await expect(guestPage.getByTestId('booking-itemized-summary')).toContainText(scenario.villaTitle);
      await expect(guestPage.getByTestId('booking-maps-btn')).toBeVisible();
      await assertViewportAndImagesHealthy(guestPage, `${testInfo.project.name} booking-confirmed`);

      if (scenario.hasPlatformGuestInvoice) {
        const invoiceResPromise = guestPage.waitForResponse(
          (res) => res.url().includes(`/api/v1/bookings/${bookingCode}/invoice/pdf`),
        );
        await guestPage.getByTestId('download-invoice-btn').click();
        const invoiceRes = await invoiceResPromise;
        expect(invoiceRes.status()).toBe(200);
        expect(invoiceRes.headers()['content-type']).toContain('application/pdf');
      } else {
        await expect(guestPage.getByTestId('section52-invoice-note')).toBeVisible();
      }

      await guestPage.getByTestId('kyc-guest-name-input').fill(scenario.guestName);
      await selectLuxuryOption(guestPage, 'kyc-id-type-select', { value: 'AADHAAR' });
      await guestPage.getByTestId('kyc-file-input').setInputFiles({
        name: 'guest-id.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await guestPage.getByTestId('kyc-submit-btn').click();
      await expect(guestPage.getByTestId('kyc-success-banner')).toBeVisible();
      await expect(guestPage.getByTestId('kyc-uploaded-list')).toContainText(scenario.guestName);

      // Re-verify booked leaf unit is now unavailable on PDP for the exact booked dates
      await guestPage.goto(
        `http://localhost:4200/villa/${scenario.villaSlug}?checkIn=${todayIst}&checkOut=${checkOutTodayPlus2}&adults=2`,
      );
      await expect(guestPage.getByTestId(`unit-option-room-${selectedUnitId}`)).toBeDisabled();
      await guestPage.waitForLoadState('networkidle');

      for (const restricted of ['/owner/dashboard', '/ops/today', '/admin/properties']) {
        await guestPage.goto(`http://localhost:4200${restricted}`);
        await expect(guestPage).toHaveURL(/\/unauthorized/);
        await expect(guestPage.getByTestId('unauthorized-page')).toBeVisible();
      }

      // -----------------------------------------------------------------------
      // 2. HOMEOWNER PORTAL (Context A: /owner/*) + CONCURRENT GUEST SEARCH CHECK (Context B)
      // -----------------------------------------------------------------------
      await ownerPage.goto('http://localhost:4200/partner/login');
      await ownerPage.getByTestId('login-tab-password').click();
      await ownerPage.getByTestId('login-email-input').fill(scenario.ownerEmail);
      await ownerPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
      await ownerPage.getByTestId('login-password-submit').click();

      await expect(ownerPage).toHaveURL(/\/owner\/dashboard/);
      await expect(ownerPage.getByTestId('owner-occupancy-pct')).toBeVisible();
      await assertViewportAndImagesHealthy(ownerPage, `${testInfo.project.name} owner-dashboard`);

      await ownerPage.reload();
      await expect(ownerPage).toHaveURL(/\/owner\/dashboard/);
      await expect(ownerPage.getByTestId('owner-occupancy-pct')).toBeVisible();

      await ownerPage.getByRole('link', { name: 'Calendar & Blocks' }).click();
      await expect(ownerPage).toHaveURL(/\/owner\/calendar/);
      await expect(ownerPage.getByTestId('owner-cal-weekdays')).toBeVisible();
      await selectLuxuryOption(ownerPage, 'owner-block-unit', { value: selectedUnitId });
      await selectDateRangeInCalendar(ownerPage, 'owner-block-dates-btn', scenario.blockStart, scenario.blockEnd);
      await ownerPage.getByTestId('owner-block-reason').fill('Owner Retreat E2E');
      await ownerPage.getByTestId('owner-block-submit').click();
      await expect(ownerPage.getByTestId('owner-unblock-btn').first()).toBeVisible();

      // Context B (Guest session remains intact on :4200) verifies blocked room disappears immediately
      await guestPage.goto(
        `http://localhost:4200/villa/${scenario.villaSlug}?checkIn=${scenario.blockStart}&checkOut=${scenario.blockEnd}&adults=2`,
      );
      await expect(guestPage.getByTestId(`unit-option-room-${selectedUnitId}`)).toBeDisabled();
      await guestPage.waitForLoadState('networkidle');

      // Back in Context A: Unblock so seed inventory stays clean & verify Payouts PDF
      await Promise.all([
        ownerPage.waitForResponse(
          (res) => res.url().includes('/api/v1/owner/blocks/') && res.request().method() === 'DELETE',
        ),
        ownerPage.getByTestId('owner-unblock-btn').first().click(),
      ]);
      await expect(ownerPage.getByTestId('owner-cal-weekdays')).toBeVisible();
      await ownerPage.waitForLoadState('networkidle');

      await ownerPage.getByRole('link', { name: 'Payout Statements' }).click();
      await expect(ownerPage).toHaveURL(/\/owner\/payouts/);
      await expect(ownerPage.getByTestId('owner-net-total')).toContainText('₹');
      const ownerPdfPromise = ownerPage.waitForResponse((res) =>
        res.url().includes('/api/v1/owner/payouts/export-pdf'),
      );
      await ownerPage.getByTestId('owner-payout-pdf-btn').click();
      const ownerPdfRes = await ownerPdfPromise;
      expect(ownerPdfRes.status()).toBe(200);
      expect(ownerPdfRes.headers()['content-type']).toContain('application/pdf');
      await assertViewportAndImagesHealthy(ownerPage, `${testInfo.project.name} owner-payouts`);

      // -----------------------------------------------------------------------
      // 3. CARETAKER OPS PWA (Context C: /ops/*)
      // -----------------------------------------------------------------------
      await opsPage.goto('http://localhost:4200/partner/login');
      await opsPage.getByTestId('login-tab-otp').click();
      await opsPage.getByTestId('login-phone-input').fill(scenario.caretakerPhone);
      await opsPage.getByTestId('login-otp-submit').click();
      await expect(opsPage.getByTestId('login-otp-input')).toBeVisible();
      const caretakerOtp = await readOtpFromRedis(scenario.caretakerPhone);
      await opsPage.getByTestId('login-otp-input').fill(caretakerOtp);
      await opsPage.getByTestId('login-otp-submit').click();

      await expect(opsPage).toHaveURL(/\/ops\/today/);
      await expect(opsPage.getByTestId('ops-meal-headcounts')).toBeVisible();
      const arrivalCheckinLink = opsPage.locator(
        `a[data-testid="ops-checkin-link"][href*="${bookingCode}"]`,
      );
      await expect(arrivalCheckinLink).toBeVisible();
      await assertViewportAndImagesHealthy(opsPage, `${testInfo.project.name} ops-today`);

      await arrivalCheckinLink.click();
      await expect(opsPage).toHaveURL(new RegExp(`/ops/checkin/${bookingCode}`));
      await opsPage.getByTestId('ops-kyc-signed-url-btn').first().click();
      await expect(opsPage.getByTestId('ops-signed-url-box')).toBeVisible();
      await Promise.all([
        opsPage.waitForResponse(
          (res) => res.url().includes('/verify') && res.request().method() === 'POST' && res.status() === 200,
        ),
        opsPage.getByTestId('ops-kyc-verify-btn').first().click(),
      ]);
      await expect(opsPage.getByTestId('ops-mark-checkin-btn')).toBeEnabled();
      await Promise.all([
        opsPage.waitForResponse(
          (res) =>
            res.url().includes(`/api/v1/ops/bookings/${bookingCode}/checkin`) &&
            res.request().method() === 'POST' &&
            res.status() === 200,
        ),
        opsPage.getByTestId('ops-mark-checkin-btn').click(),
      ]);
      await expect(opsPage.locator('body')).toContainText('CHECKED_IN');

      await opsPage.goto(`http://localhost:4200/ops/checkout/${bookingCode}`);
      await opsPage.locator('#ops-insp-photo').setInputFiles({
        name: 'room-inspection.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      const inspUploadPromise = opsPage.waitForResponse((res) =>
        res.url().includes(`/api/v1/ops/bookings/${bookingCode}/inspection-photo`),
      );
      await opsPage.getByRole('button', { name: 'Upload Inspection Photo' }).click();
      expect((await inspUploadPromise).status()).toBe(201);

      await expect(opsPage.getByTestId('ops-insp-signed-url-btn').first()).toBeVisible();
      await opsPage.getByTestId('ops-insp-signed-url-btn').first().click();
      await expect(opsPage.getByTestId('ops-insp-signed-url-box')).toBeVisible();

      await opsPage.getByTestId('ops-mark-checkout-btn').click();
      await expect(opsPage.locator('body')).toContainText('COMPLETED');
      await assertViewportAndImagesHealthy(opsPage, `${testInfo.project.name} ops-checkout`);

      // -----------------------------------------------------------------------
      // 4. SUPER ADMIN CONSOLE (Context D: /admin/*)
      // -----------------------------------------------------------------------
      await adminPage.goto('http://localhost:4200/partner/login');
      await adminPage.getByTestId('login-tab-password').click();
      await adminPage.getByTestId('login-email-input').fill(ADMIN_EMAIL);
      await adminPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
      await adminPage.getByTestId('login-password-submit').click();

      await expect(adminPage).toHaveURL(/\/admin\/properties/);
      await adminPage.waitForLoadState('networkidle');
      await adminPage.reload();
      await expect(adminPage).toHaveURL(/\/admin\/properties/);
      await adminPage.waitForLoadState('networkidle');

      await adminPage.getByRole('link', { name: 'Pricing & Tax Rules' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/pricing/);
      await expect(adminPage.getByTestId('override-unit-select')).toBeVisible();
      await selectDateRangeInCalendar(adminPage, 'override-dates-btn', scenario.overrideStart, scenario.overrideEnd);
      await adminPage.locator('#ov-price').fill('11500');
      await adminPage.locator('#ov-min').fill('2');
      await adminPage.locator('#ov-label').fill('Live E2E Override');
      const overrideCreatePromise = adminPage.waitForResponse(
        (res) => res.url().endsWith('/pricing-overrides') && res.request().method() === 'POST',
      );
      await adminPage.getByTestId('override-submit-btn').click();
      expect((await overrideCreatePromise).status()).toBe(201);

      const overrideRow = adminPage.locator('div.rounded-xl', { hasText: 'Live E2E Override' }).filter({
        has: adminPage.getByRole('button', { name: 'Delete' }),
      }).first();
      await expect(overrideRow).toBeVisible();
      await Promise.all([
        adminPage.waitForResponse((res) => res.url().includes('/api/v1/admin/pricing-overrides/') && res.request().method() === 'DELETE'),
        overrideRow.getByRole('button', { name: 'Delete' }).click(),
      ]);
      await adminPage.waitForLoadState('networkidle');
      await assertViewportAndImagesHealthy(adminPage, `${testInfo.project.name} admin-pricing`);

      await adminPage.getByRole('link', { name: 'Bookings & WhatsApp' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/bookings/);
      await expect(adminPage.getByTestId('manual-wa-unit')).toBeVisible();
      await expect(adminPage.getByTestId('manual-wa-submit')).toBeDisabled();
      await adminPage.getByTestId('manual-wa-phone').fill(scenario.guestPhone);
      await adminPage.locator('#wa-name').fill('WhatsApp Concierge Guest');
      await selectDateRangeInCalendar(adminPage, 'manual-wa-dates-btn', scenario.waStart, scenario.waEnd);
      await expect(adminPage.getByTestId('manual-wa-submit')).toBeEnabled();
      await adminPage.getByTestId('manual-wa-ttl').fill('120');
      const waHoldPromise = adminPage.waitForResponse(
        (res) => res.url().endsWith('/api/v1/admin/bookings/manual') && res.request().method() === 'POST',
      );
      await adminPage.getByTestId('manual-wa-submit').click();
      const waHoldRes = await waHoldPromise;
      expect(waHoldRes.status()).toBe(201);
      const waData = (await waHoldRes.json()) as { bookingCode: string };
      await expect(adminPage.getByTestId('manual-wa-payment-link')).toBeVisible();

      const waRow = adminPage.locator('tr', { hasText: waData.bookingCode }).filter({
        has: adminPage.getByTestId('admin-cancel-booking-btn'),
      }).first();
      await expect(waRow).toBeVisible();
      await waRow.getByTestId('admin-cancel-booking-btn').click();
      await expect(adminPage.getByTestId('cancel-confirm-modal')).toBeVisible();
      await Promise.all([
        adminPage.waitForResponse((res) => res.url().includes(`/api/v1/admin/bookings/${waData.bookingCode}/cancel`) && res.request().method() === 'POST'),
        adminPage.getByTestId('confirm-cancel-btn').click(),
      ]);
      await adminPage.waitForLoadState('networkidle');
      await assertViewportAndImagesHealthy(adminPage, `${testInfo.project.name} admin-bookings`);

      await adminPage.getByRole('link', { name: 'Finance & GSTR-8' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/finance/);
      await selectLuxuryMonth(adminPage, 'fin-month', currentMonth);

      await adminPage.getByRole('tab', { name: /Monthly GSTR-8/i }).click();
      await expect(adminPage.getByTestId('gstr8-total-tcs')).toContainText('₹');
      const gstrCsvPromise = adminPage.waitForResponse(
        (res) => res.url().includes('/api/v1/admin/finance/gstr8') && res.url().includes('format=csv'),
      );
      await adminPage.getByTestId('gstr8-csv-btn').click();
      expect((await gstrCsvPromise).status()).toBe(200);
      await assertViewportAndImagesHealthy(adminPage, `${testInfo.project.name} admin-finance-gstr8`);

      await adminPage.getByRole('tab', { name: /Sequential FY Invoices/i }).click();
      const invPdfPromise = adminPage.waitForResponse(
        (res) => res.url().includes('/api/v1/admin/finance/invoices/') && res.url().endsWith('/pdf'),
      );
      await adminPage.getByTestId('admin-invoice-pdf-btn').first().click();
      const adminInvRes = await invPdfPromise;
      expect(adminInvRes.status()).toBe(200);
      expect(adminInvRes.headers()['content-type']).toContain('application/pdf');
      await assertViewportAndImagesHealthy(adminPage, `${testInfo.project.name} admin-finance-invoices`);

      guestMonitor.assertClean(testInfo.project.name);
      ownerMonitor.assertClean(testInfo.project.name);
      opsMonitor.assertClean(testInfo.project.name);
      adminMonitor.assertClean(testInfo.project.name);
    } finally {
      await Promise.all([
        guestCtx.close(),
        ownerCtx.close(),
        opsCtx.close(),
        adminCtx.close(),
      ]);
      cleanupLiveFullstackArtifacts(scenario.guestPhone, todayIst);
      resetOtpRedisKeys(scenario.guestPhone);
      resetOtpRedisKeys(scenario.caretakerPhone);
    }
  });
});
