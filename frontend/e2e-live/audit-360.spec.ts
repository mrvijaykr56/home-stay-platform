import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const API_BASE = 'http://localhost:8080';
const WEB_BASE = 'http://localhost:4200';

function readEnvValue(key: string, fallback: string): string {
  const envPath = path.resolve(process.cwd(), '..', '.env');
  if (!fs.existsSync(envPath)) return fallback;
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq > 0 && line.slice(0, eq).trim() === key) {
      return line.slice(eq + 1).trim();
    }
  }
  return fallback;
}

const ADMIN_EMAIL = readEnvValue('BOOTSTRAP_ADMIN_EMAIL', 'admin@homestay.local');
const ADMIN_PASSWORD = readEnvValue('BOOTSTRAP_ADMIN_PASSWORD', 'AdminLocalDev!ChangeMe123');
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function formatIstDate(offsetDays: number): string {
  const istMs = Date.now() + 5.5 * 3600 * 1000 + offsetDays * 86400 * 1000;
  const d = new Date(istMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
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
    if (/^\d{6}$/.test(val)) return val;
    if (/^[a-f0-9]{64}$/i.test(val)) {
      const target = val.toLowerCase();
      for (let n = 0; n < 1_000_000; n += 1) {
        const candidate = String(n).padStart(6, '0');
        if (createHash('sha256').update(candidate).digest('hex') === target) {
          return candidate;
        }
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out reading OTP from Redis for ${normalizedPhone}`);
}

function cleanupSyntheticBookings(phones: string[], checkInIso: string, checkOutIso: string): void {
  const quoted = phones.map((p) => `'${p}'`).join(', ');
  const sql = `
    DELETE FROM availability_blocks WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    DELETE FROM guest_kyc WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    DELETE FROM booking_inspection_photos WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    DELETE FROM booking_refunds WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    DELETE FROM invoices WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    ALTER TABLE payout_ledger DISABLE TRIGGER ALL;
    DELETE FROM payout_ledger WHERE booking_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    ALTER TABLE payout_ledger ENABLE TRIGGER ALL;
    DELETE FROM outbox_events WHERE aggregate_id IN (SELECT b.id FROM bookings b JOIN users u ON b.guest_id = u.id WHERE u.phone IN (${quoted}));
    DELETE FROM bookings WHERE guest_id IN (SELECT id FROM users WHERE phone IN (${quoted}));
  `;
  execFileSync('docker', ['exec', 'homestay-postgres', 'psql', '-U', 'homestay', '-d', 'homestay', '-c', sql]);
  const startMs = Date.parse(`${checkInIso}T00:00:00Z`);
  const endMs = Date.parse(`${checkOutIso}T00:00:00Z`);
  const keys: string[] = [];
  for (let ms = startMs; ms < endMs; ms += 86400 * 1000) {
    const night = new Date(ms).toISOString().slice(0, 10);
    const keysRaw = execFileSync(
      'docker',
      ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', `lock:unit:*:${night}*`],
      { encoding: 'utf8' },
    ).trim();
    for (const k of keysRaw.split(/\r?\n/)) {
      if (k.trim()) keys.push(k.trim());
    }
  }
  if (keys.length > 0) {
    execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', 'DEL', ...new Set(keys)]);
  }
}

interface StrictMonitor {
  assertClean: (label: string) => void;
}

function attachStrictMonitor(page: Page, projectName: string): StrictMonitor {
  const errors: string[] = [];
  const startedAt = new WeakMap<object, number>();
  let isMainNavigating = false;

  page.on('console', (msg) => {
    const txt = msg.text();
    if (msg.type() === 'error') {
      errors.push(`[${projectName}] console.error: ${txt}`);
    } else if (/NG05\d\d|hydration mismatch/i.test(txt)) {
      errors.push(`[${projectName}] SSR hydration warning: ${txt}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`[${projectName}] pageerror: ${err.message}`);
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
    const reason = req.failure()?.errorText ?? 'unknown';
    const isMediaStreamAbort = req.resourceType() === 'media' || /\.(mp4|webm)(\?|$)/i.test(req.url());
    const isNavigatingMediaAssetAbort =
      isMainNavigating &&
      (req.resourceType() === 'image' || req.resourceType() === 'font') &&
      req.url().includes('/media/');
    const isBenignAbort =
      (reason === 'net::ERR_ABORTED' || /cancelled|aborted/i.test(reason)) &&
      (isMediaStreamAbort ||
        isNavigatingMediaAssetAbort ||
        req.url().includes('/api/v1/properties') ||
        req.url().includes('/api/v1/bookings/quote') ||
        req.url().includes('/api/v1/owner/calendar') ||
        req.url().includes('/api/v1/owner/payouts') ||
        req.url().includes('/api/v1/admin/finance/') ||
        req.url().endsWith('/events'));
    if (!isBenignAbort) {
      errors.push(`[${projectName}] requestfailed: ${req.method()} ${req.url()} -> ${reason}`);
    }
  });
  page.on('response', (res) => {
    const req = res.request();
    const t0 = startedAt.get(req);
    const ms = t0 ? Date.now() - t0 : 0;
    if (res.status() >= 400) {
      errors.push(`[${projectName}] HTTP ${res.status()}: ${req.method()} ${req.url()}`);
    }
    if (ms > 5000) {
      errors.push(`[${projectName}] Slow HTTP (${ms}ms): ${req.method()} ${req.url()}`);
    }
  });

  return {
    assertClean(label: string) {
      expect(errors, `Strict monitor errors at [${projectName}:${label}]`).toEqual([]);
    },
  };
}

async function assertAxeWcagClean(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(
    severe,
    `Critical/Serious WCAG 2.1 AA violations at [${label}]:\n${JSON.stringify(
      severe.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target) })),
      null,
      2,
    )}`,
  ).toEqual([]);
}

async function assertResponsiveAndImages(page: Page, label: string): Promise<void> {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dims.scrollWidth, `Horizontal overflow at [${label}]`).toBeLessThanOrEqual(dims.clientWidth);

  const brokenImgs = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const s = window.getComputedStyle(img);
      return s.display !== 'none' && s.visibility !== 'hidden';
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
    return imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  });
  expect(brokenImgs, `Broken images at [${label}]`).toEqual([]);
}

test.describe('360-Degree Audit: Cross-Browser, Viewport, A11y, Web Vitals, Security Headers & Portals', () => {
  test('Public Storefront SSR, Headers, Web Vitals, WCAG 2.1 AA, Lightbox Keyboard & Viewport Parity', async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name;
    const monitor = attachStrictMonitor(page, project);

    await page.addInitScript(() => {
      (window as unknown as Record<string, number>)['__clsTotal'] = 0;
      if (typeof PerformanceObserver !== 'undefined') {
        const supported = PerformanceObserver.supportedEntryTypes || [];
        if (supported.includes('layout-shift')) {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
              if (!entry.hadRecentInput) {
                (window as unknown as Record<string, number>)['__clsTotal'] += entry.value ?? 0;
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        }
      }
    });

    // 1. Home (/) SSR + Security Headers + Web Vitals + Axe
    const homeRes = await page.goto(`${WEB_BASE}/`, { waitUntil: 'networkidle' });
    expect(homeRes?.status()).toBe(200);
    const headers = homeRes?.headers() ?? {};
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['cross-origin-embedder-policy']).toBe('credentialless');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("'nonce-");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-hashes'");
    expect(csp).not.toMatch(/img-src[^;]*\shttps:/);

    const preloadHrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('link[rel="preload"][as="image"]')).map((el) =>
        el.getAttribute('href') ?? '',
      ),
    );
    for (const href of preloadHrefs) {
      expect(href.startsWith('/')).toBe(true);
    }

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await assertResponsiveAndImages(page, `${project}:home`);
    await assertAxeWcagClean(page, `${project}:home`);

    const vitalsHome = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      return {
        cls: (window as unknown as Record<string, number>)['__clsTotal'] ?? 0,
        ttfb: nav ? nav.responseStart - nav.requestStart : 0,
      };
    });
    expect(vitalsHome.cls, `CLS budget exceeded on / (${project})`).toBeLessThan(0.05);
    expect(vitalsHome.ttfb, `TTFB exceeded on / (${project})`).toBeLessThan(1500);

    // 2. Listing (/stays/Mukteshwar) + Quick filter interaction + Axe
    await page.goto(`${WEB_BASE}/stays/Mukteshwar`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('villa-card').first()).toBeVisible();
    await assertResponsiveAndImages(page, `${project}:stays`);
    await assertAxeWcagClean(page, `${project}:stays`);

    // 3. PDP (/villa/nanda-skyglass-mukteshwar) + JSON-LD + Lightbox Keyboard/Focus + Axe
    const ssrHtml = await (await page.request.get(`${WEB_BASE}/villa/nanda-skyglass-mukteshwar`)).text();
    expect(ssrHtml).toContain('"@type":"LodgingBusiness"');

    await page.goto(`${WEB_BASE}/villa/nanda-skyglass-mukteshwar`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await assertResponsiveAndImages(page, `${project}:pdp`);
    await assertAxeWcagClean(page, `${project}:pdp`);

    await page.getByTestId('pdp-view-all-photos-btn').click();
    const lightbox = page.getByTestId('pdp-lightbox-modal');
    await expect(lightbox).toBeVisible();
    await expect(lightbox).toHaveAttribute('role', 'dialog');
    await expect(lightbox).toHaveAttribute('aria-modal', 'true');
    await assertAxeWcagClean(page, `${project}:pdp-lightbox`);
    await page.keyboard.press('ArrowRight');
    await expect(lightbox).toContainText(/\b2 \/ \d+/);
    await page.keyboard.press('ArrowLeft');
    await expect(lightbox).toContainText(/\b1 \/ \d+/);
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();

    // 4. Guest Login (/login) & Partner Login (/partner/login) Axe + Responsive check
    await page.goto(`${WEB_BASE}/login`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('login-tab-password')).toHaveCount(0);
    await assertResponsiveAndImages(page, `${project}:login`);
    await assertAxeWcagClean(page, `${project}:login`);

    await page.goto(`${WEB_BASE}/partner/login`, { waitUntil: 'networkidle' });
    await assertResponsiveAndImages(page, `${project}:partner-login`);
    await assertAxeWcagClean(page, `${project}:partner-login`);

    monitor.assertClean('public-360');
  });

  test('Portals (Checkout, Booking Status, Owner, Ops, Admin, Unauthorized) A11y, Mobile 390px Layout & Stored XSS Escape', async ({
    browser,
    request,
  }, testInfo) => {
    const project = testInfo.project.name;
    if (project !== 'desktop-chromium' && project !== 'mobile-chromium') {
      test.skip(true, 'Authenticated portal + DB mutation 360 check executes on Desktop 1440px and Mobile 390px Chromium');
    }

    const viewport = project === 'mobile-chromium' ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const guestPhone = project === 'mobile-chromium' ? '+919608800002' : '+919608800001';
    const caretakerPhone = '+919711100205';
    const checkIn = formatIstDate(0);
    const checkOut = formatIstDate(2);

    cleanupSyntheticBookings([guestPhone], checkIn, checkOut);
    resetOtpRedisKeys(guestPhone);
    resetOtpRedisKeys(caretakerPhone);

    const xssPayload = 'Guest <img src=x onerror="window.__xssTriggered=true"> Name';

    try {
      // Seed Guest OTP login + hold + simulate-success + Stored XSS payload in Guest KYC via API
      await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: guestPhone } });
      const guestOtp = await readOtpFromRedis(guestPhone);
      const guestAuth = (await (
        await request.post(`${API_BASE}/api/v1/auth/otp/verify`, { data: { phone: guestPhone, otp: guestOtp } })
      ).json()) as { accessToken: string };

      const propDetail = (await (
        await request.get(`${API_BASE}/api/v1/properties/nanda-skyglass-mukteshwar?checkIn=${checkIn}&checkOut=${checkOut}&adults=2`)
      ).json()) as { units: { id: string; unitType: string }[]; availableUnitIds?: string[] | null };
      const roomUnit =
        propDetail.units.find((u) => u.unitType === 'ROOM' && (propDetail.availableUnitIds ?? []).includes(u.id)) ??
        propDetail.units.find((u) => u.unitType === 'ROOM')!;

      const holdRes = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${guestAuth.accessToken}`, 'Idempotency-Key': `a11y-${project}-${Date.now()}` },
        data: { unitId: roomUnit.id, checkIn, checkOut, adults: 2, children: 0, pets: 0, guestState: 'Uttarakhand' },
      });
      expect(holdRes.status()).toBe(201);
      const hold = (await holdRes.json()) as { bookingCode: string };

      const simRes = await request.post(`${API_BASE}/api/v1/dev/payments/simulate-success`, {
        headers: { Authorization: `Bearer ${guestAuth.accessToken}` },
        data: { bookingCode: hold.bookingCode },
      });
      expect(simRes.status()).toBe(200);

      const kycRes = await request.post(`${API_BASE}/api/v1/bookings/${hold.bookingCode}/kyc`, {
        headers: { Authorization: `Bearer ${guestAuth.accessToken}` },
        multipart: {
          guestName: xssPayload,
          idType: 'AADHAAR',
          foreignNational: 'false',
          file: { name: 'id.png', mimeType: 'image/png', buffer: TINY_PNG_BUFFER },
        },
      });
      expect(kycRes.status()).toBe(201);

      // 1. Checkout & Booking Confirmation & Unauthorized under Guest context
      const guestCtx = await browser.newContext({ viewport });
      const guestPage = await guestCtx.newPage();
      const guestMonitor = attachStrictMonitor(guestPage, `${project}-guest`);
      try {
        await guestPage.goto(`${WEB_BASE}/checkout/new?slug=nanda-skyglass-mukteshwar&unitId=${roomUnit.id}&checkIn=${formatIstDate(90)}&checkOut=${formatIstDate(92)}&adults=2&children=0&pets=0`, {
          waitUntil: 'networkidle',
        });
        await assertResponsiveAndImages(guestPage, `${project}:checkout`);
        await assertAxeWcagClean(guestPage, `${project}:checkout`);

        // Authenticate Guest in browser via OTP UI with returnUrl directly to /bookings/:code
        await guestPage.goto(`${WEB_BASE}/login?returnUrl=${encodeURIComponent('/bookings/' + hold.bookingCode)}`, {
          waitUntil: 'networkidle',
        });
        resetOtpRedisKeys(guestPhone);
        await guestPage.getByTestId('login-phone-input').fill(guestPhone);
        await guestPage.getByTestId('login-otp-submit').click();
        await expect(guestPage.getByTestId('login-otp-input')).toBeVisible();
        await guestPage.getByTestId('login-otp-input').fill(await readOtpFromRedis(guestPhone));
        await guestPage.getByTestId('login-otp-submit').click();
        await expect(guestPage).toHaveURL(new RegExp(`/bookings/${hold.bookingCode}`));
        await guestPage.waitForLoadState('networkidle');
        await expect(guestPage.getByTestId('booking-confirmed-banner')).toBeVisible();
        await assertResponsiveAndImages(guestPage, `${project}:booking-status`);
        await assertAxeWcagClean(guestPage, `${project}:booking-status`);

        await guestPage.goto(`${WEB_BASE}/admin/properties`, { waitUntil: 'networkidle' });
        await expect(guestPage).toHaveURL(/\/unauthorized/);
        await assertResponsiveAndImages(guestPage, `${project}:unauthorized`);
        await assertAxeWcagClean(guestPage, `${project}:unauthorized`);

        guestMonitor.assertClean('guest-portals');
      } finally {
        await guestCtx.close();
      }

      // 2. Owner Portals (Dashboard, Calendar, Payouts) Mobile + Axe
      const ownerCtx = await browser.newContext({ viewport });
      const ownerPage = await ownerCtx.newPage();
      const ownerMonitor = attachStrictMonitor(ownerPage, `${project}-owner`);
      try {
        await ownerPage.goto(`${WEB_BASE}/partner/login`, { waitUntil: 'networkidle' });
        await ownerPage.getByTestId('login-tab-password').click();
        await ownerPage.getByTestId('login-email-input').fill('owner.mukteshwar@homestay.local');
        await ownerPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
        await ownerPage.getByTestId('login-password-submit').click();
        await expect(ownerPage).toHaveURL(/\/owner\/dashboard/);
        await expect(ownerPage.getByTestId('owner-occupancy-pct')).toBeVisible();
        await assertResponsiveAndImages(ownerPage, `${project}:owner-dashboard`);
        await assertAxeWcagClean(ownerPage, `${project}:owner-dashboard`);

        await ownerPage.goto(`${WEB_BASE}/owner/calendar`, { waitUntil: 'networkidle' });
        await expect(ownerPage.getByTestId('owner-cal-weekdays')).toBeVisible();
        await assertResponsiveAndImages(ownerPage, `${project}:owner-calendar`);
        await assertAxeWcagClean(ownerPage, `${project}:owner-calendar`);

        await ownerPage.goto(`${WEB_BASE}/owner/payouts`, { waitUntil: 'networkidle' });
        await expect(ownerPage.getByTestId('owner-net-total')).toBeVisible();
        await assertResponsiveAndImages(ownerPage, `${project}:owner-payouts`);
        await assertAxeWcagClean(ownerPage, `${project}:owner-payouts`);

        ownerMonitor.assertClean('owner-portals');
      } finally {
        await ownerCtx.close();
      }

      // 3. Caretaker Ops Portals + Stored XSS Escape Check on /ops/checkin/:code
      const opsCtx = await browser.newContext({ viewport });
      const opsPage = await opsCtx.newPage();
      const opsMonitor = attachStrictMonitor(opsPage, `${project}-ops`);
      try {
        await opsPage.goto(`${WEB_BASE}/partner/login`, { waitUntil: 'networkidle' });
        await opsPage.getByTestId('login-tab-otp').click();
        await opsPage.getByTestId('login-phone-input').fill(caretakerPhone);
        await opsPage.getByTestId('login-otp-submit').click();
        await expect(opsPage.getByTestId('login-otp-input')).toBeVisible();
        await opsPage.getByTestId('login-otp-input').fill(await readOtpFromRedis(caretakerPhone));
        await opsPage.getByTestId('login-otp-submit').click();
        await expect(opsPage).toHaveURL(/\/ops\/today/);
        await expect(opsPage.getByTestId('ops-meal-headcounts')).toBeVisible();
        await assertResponsiveAndImages(opsPage, `${project}:ops-today`);
        await assertAxeWcagClean(opsPage, `${project}:ops-today`);

        await opsPage.goto(`${WEB_BASE}/ops/checkin/${hold.bookingCode}`, { waitUntil: 'networkidle' });
        await expect(opsPage.getByTestId('ops-mark-checkin-btn')).toBeVisible();
        // Verify Stored XSS payload in KYC guestName is escaped and did NOT execute
        await expect(opsPage.locator('body')).toContainText(xssPayload);
        const xssTriggered = await opsPage.evaluate(() => Boolean((window as unknown as Record<string, unknown>)['__xssTriggered']));
        expect(xssTriggered).toBe(false);
        const unescapedImgCount = await opsPage.locator('img[src="x"]').count();
        expect(unescapedImgCount).toBe(0);

        await assertResponsiveAndImages(opsPage, `${project}:ops-checkin`);
        await assertAxeWcagClean(opsPage, `${project}:ops-checkin`);

        await opsPage.goto(`${WEB_BASE}/ops/checkout/${hold.bookingCode}`, { waitUntil: 'networkidle' });
        await expect(opsPage.getByTestId('ops-mark-checkout-btn')).toBeVisible();
        await assertResponsiveAndImages(opsPage, `${project}:ops-checkout`);
        await assertAxeWcagClean(opsPage, `${project}:ops-checkout`);

        opsMonitor.assertClean('ops-portals');
      } finally {
        await opsCtx.close();
      }

      // 4. Super Admin Portals (/admin/properties, /admin/pricing, /admin/bookings, /admin/finance)
      const adminCtx = await browser.newContext({ viewport });
      const adminPage = await adminCtx.newPage();
      const adminMonitor = attachStrictMonitor(adminPage, `${project}-admin`);
      try {
        await adminPage.goto(`${WEB_BASE}/partner/login`, { waitUntil: 'networkidle' });
        await adminPage.getByTestId('login-tab-password').click();
        await adminPage.getByTestId('login-email-input').fill(ADMIN_EMAIL);
        await adminPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
        await adminPage.getByTestId('login-password-submit').click();
        await expect(adminPage).toHaveURL(/\/admin\/properties/);
        await expect(adminPage.getByTestId('prop-owner-id')).toBeVisible();
        await assertResponsiveAndImages(adminPage, `${project}:admin-properties`);
        await assertAxeWcagClean(adminPage, `${project}:admin-properties`);

        await adminPage.goto(`${WEB_BASE}/admin/pricing`, { waitUntil: 'networkidle' });
        await expect(adminPage.getByTestId('pricing-property-select')).toBeVisible();
        await assertResponsiveAndImages(adminPage, `${project}:admin-pricing`);
        await assertAxeWcagClean(adminPage, `${project}:admin-pricing`);

        await adminPage.goto(`${WEB_BASE}/admin/bookings`, { waitUntil: 'networkidle' });
        await expect(adminPage.getByTestId('bookings-filter-property')).toBeVisible();
        await assertResponsiveAndImages(adminPage, `${project}:admin-bookings`);
        await assertAxeWcagClean(adminPage, `${project}:admin-bookings`);

        await adminPage.goto(`${WEB_BASE}/admin/finance`, { waitUntil: 'networkidle' });
        await expect(adminPage.getByTestId('settle-utr-input')).toBeHidden();
        await assertResponsiveAndImages(adminPage, `${project}:admin-finance`);
        await assertAxeWcagClean(adminPage, `${project}:admin-finance`);

        adminMonitor.assertClean('admin-portals');
      } finally {
        await adminCtx.close();
      }
    } finally {
      cleanupSyntheticBookings([guestPhone], checkIn, checkOut);
      resetOtpRedisKeys(guestPhone);
      resetOtpRedisKeys(caretakerPhone);
    }
  });
});
