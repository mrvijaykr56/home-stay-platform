import { createHash, createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const API_BASE = 'http://localhost:8080';
const WEB_BASE = 'http://localhost:4200';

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

async function selectSingleDateInCalendar(page: Page, triggerTestId: string, isoDate: string): Promise<void> {
  await page.getByTestId(triggerTestId).click();
  await expect(page.getByTestId('availability-calendar-modal')).toBeVisible();
  const [yyyy, mm] = isoDate.split('-');
  await page.getByTestId('calendar-month-select').click();
  await page
    .getByTestId('calendar-month-select-listbox')
    .getByRole('option', { name: `${SHORT_MONTHS[Number(mm) - 1]} ${yyyy}` })
    .click();
  await page.getByTestId(`cal-day-${isoDate}`).click();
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

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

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
  throw new Error(`Timed out reading OTP from Redis for ${normalizedPhone}`);
}

function runPsql(sql: string): void {
  execFileSync('docker', [
    'exec',
    'homestay-postgres',
    'psql',
    '-U',
    'homestay',
    '-d',
    'homestay',
    '-c',
    sql,
  ]);
}

function cleanupSyntheticBookingsByPhones(phones: string[]): void {
  const quoted = phones.map((p) => `'${p}'`).join(', ');
  runPsql(`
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
    DELETE FROM availability_blocks WHERE reason LIKE 'Owner %Audit Block%';
  `);
  const keysRaw = [
    ...execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', 'lock:unit:*:2028-*'], { encoding: 'utf8' }).trim().split(/\r?\n/),
    ...execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', 'lock:unit:*:2029-*'], { encoding: 'utf8' }).trim().split(/\r?\n/),
    ...execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', 'lock:unit:*:203*-*'], { encoding: 'utf8' }).trim().split(/\r?\n/),
  ]
    .map((k) => k.trim())
    .filter(Boolean);
  if (keysRaw.length > 0) {
    execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', 'DEL', ...new Set(keysRaw)]);
  }
}

function cleanupTempPropertySlugPrefix(slugPrefix: string): void {
  runPsql(`
    DELETE FROM availability_blocks WHERE unit_id IN (SELECT u.id FROM units u JOIN properties p ON u.property_id = p.id WHERE p.slug LIKE '${slugPrefix}%');
    DELETE FROM pricing_overrides WHERE unit_id IN (SELECT u.id FROM units u JOIN properties p ON u.property_id = p.id WHERE p.slug LIKE '${slugPrefix}%') OR label LIKE 'E2E Audit%';
    DELETE FROM property_caretakers WHERE property_id IN (SELECT id FROM properties WHERE slug LIKE '${slugPrefix}%');
    DELETE FROM properties WHERE slug LIKE '${slugPrefix}%';
    DELETE FROM coupons WHERE code LIKE 'E2ECPN%';
    DELETE FROM tax_rules WHERE description LIKE 'E2E Audit Slab%';
  `);
}

interface StrictMonitor {
  allowNextHttpError: (matcher: (url: string, status: number) => boolean) => void;
  assertClean: (label: string) => void;
}

function attachStrictMonitor(page: Page, roleLabel: string): StrictMonitor {
  const violations: string[] = [];
  const startedAt = new WeakMap<object, number>();
  let allowedOnce: ((url: string, status: number) => boolean) | null = null;
  let isMainNavigating = false;

  page.on('console', (msg) => {
    const txt = msg.text();
    if (msg.type() === 'error') {
      if (allowedOnce && /(?:400|401|403|404|409|429|502)/.test(txt)) {
        return;
      }
      violations.push(`[${roleLabel}] console.error: ${txt}`);
    } else if (/NG05\d\d|hydration mismatch/i.test(txt)) {
      violations.push(`[${roleLabel}] SSR hydration warning: ${txt}`);
    }
  });

  page.on('pageerror', (err) => {
    violations.push(`[${roleLabel}] pageerror: ${err.message}`);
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
    const isCancelledSearch =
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
    if (!isCancelledSearch && !(allowedOnce && errText === 'net::ERR_INTERNET_DISCONNECTED')) {
      violations.push(`[${roleLabel}] requestfailed: ${req.method()} ${req.url()} -> ${errText}`);
    }
  });

  page.on('response', (res) => {
    const req = res.request();
    const t0 = startedAt.get(req);
    const elapsedMs = t0 ? Date.now() - t0 : 0;
    if (res.status() >= 400) {
      if (allowedOnce && allowedOnce(req.url(), res.status())) {
        return;
      }
      violations.push(`[${roleLabel}] HTTP ${res.status()}: ${req.method()} ${req.url()}`);
    }
    if (elapsedMs > 5000) {
      violations.push(`[${roleLabel}] Slow request (${elapsedMs}ms): ${req.method()} ${req.url()}`);
    }
  });

  return {
    allowNextHttpError(matcher) {
      allowedOnce = matcher;
    },
    assertClean(label: string) {
      allowedOnce = null;
      expect(violations, `Strict browser monitor violations at [${label}:${roleLabel}]`).toEqual([]);
    },
  };
}

async function assertViewportAndImages(page: Page, label: string): Promise<void> {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dims.scrollWidth, `Horizontal overflow at [${label}]`).toBeLessThanOrEqual(dims.clientWidth);

  const broken = await page.evaluate(async () => {
    const y = window.scrollY;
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
    window.scrollTo(0, y);
    return imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  });
  expect(broken, `Broken images at [${label}]`).toEqual([]);
}

test.describe.serial('Exhaustive Live Full-Stack Audit (All 78 APIs, 303 Controls, 16 Workflows)', () => {
  test('Phase 2 & 4A: Live API Invariants — Actuator, Auth 429/Logout, Race, Leaf-Unit, Turnover, Webhook Replay/Tamper, GST 9(5)/52 & Dev Private Storage', async ({
    request,
  }) => {
    if (test.info().project.name === 'mobile-chromium') {
      test.skip(true, 'API invariant suite executes once per live pass under desktop-chromium');
    }

    const phone1 = '+919900030001';
    const phone2 = '+919900030002';
    cleanupSyntheticBookingsByPhones([phone1, phone2]);
    resetOtpRedisKeys(phone1);
    resetOtpRedisKeys(phone2);

    try {
      // 1. Actuator & Admin Login / Auth me / Logout
      const healthRes = await request.get(`${API_BASE}/actuator/health`);
      expect(healthRes.status()).toBe(200);
      expect((await healthRes.json()).status).toBe('UP');

      const unauthInfo = await request.get(`${API_BASE}/actuator/info`);
      expect(unauthInfo.status()).toBe(401);

      const badLogin = await request.post(`${API_BASE}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: 'WrongPassword!123' },
      });
      expect(badLogin.status()).toBe(401);

      const adminLogin = await request.post(`${API_BASE}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      expect(adminLogin.status()).toBe(200);
      const adminAuth = (await adminLogin.json()) as { accessToken: string };

      const authInfo = await request.get(`${API_BASE}/actuator/info`, {
        headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      });
      expect(authInfo.status()).toBe(200);

      const meRes = await request.get(`${API_BASE}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      });
      expect(meRes.status()).toBe(200);
      expect((await meRes.json()).role).toBe('ADMIN');

      // 2. OTP Rate Limit (4th request -> 429) & invalid OTP 401
      const rlPhone = '+919900030099';
      resetOtpRedisKeys(rlPhone);
      for (let i = 0; i < 3; i += 1) {
        const okOtp = await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: rlPhone } });
        expect(okOtp.status()).toBe(200);
      }
      const blockedOtp = await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: rlPhone } });
      expect(blockedOtp.status()).toBe(429);
      resetOtpRedisKeys(rlPhone);

      const badPhoneOtp = await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: '123' } });
      expect(badPhoneOtp.status()).toBe(400);

      await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: phone1 } });
      const wrongVerify = await request.post(`${API_BASE}/api/v1/auth/otp/verify`, {
        data: { phone: phone1, otp: '000000' },
      });
      expect(wrongVerify.status()).toBe(401);
      const otp1 = await readOtpFromRedis(phone1);
      const v1 = await request.post(`${API_BASE}/api/v1/auth/otp/verify`, {
        data: { phone: phone1, otp: otp1 },
      });
      expect(v1.status()).toBe(200);
      const guest1Jwt = ((await v1.json()) as { accessToken: string }).accessToken;

      await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: phone2 } });
      const otp2 = await readOtpFromRedis(phone2);
      const v2 = await request.post(`${API_BASE}/api/v1/auth/otp/verify`, {
        data: { phone: phone2, otp: otp2 },
      });
      expect(v2.status()).toBe(200);
      const guest2Jwt = ((await v2.json()) as { accessToken: string }).accessToken;

      // Logout clears refresh cookie session
      const logoutRes = await request.post(`${API_BASE}/api/v1/auth/logout`, {
        headers: { Authorization: `Bearer ${adminAuth.accessToken}` },
      });
      expect(logoutRes.status()).toBe(204);

      // 3. Leaf-Unit & GST Quote Verification (Section 9(5) vs Section 52, IGST vs CGST+SGST)
      const nandaRes = await request.get(`${API_BASE}/api/v1/properties/nanda-skyglass-mukteshwar`);
      expect(nandaRes.status()).toBe(200);
      const nandaDetail = (await nandaRes.json()) as {
        units: { id: string; unitType: string }[];
      };
      const nandaRooms = nandaDetail.units.filter((u) => u.unitType === 'ROOM');
      const nandaVilla = nandaDetail.units.find((u) => u.unitType === 'ENTIRE_VILLA')!;
      const room1Id = nandaRooms[0].id;
      const room2Id = nandaRooms[1].id;

      const intraQuote = await request.post(`${API_BASE}/api/v1/bookings/quote`, {
        data: {
          unitId: room1Id,
          checkIn: '2029-04-10',
          checkOut: '2029-04-12',
          adults: 2,
          children: 0,
          mealPlanId: null,
          couponCode: 'HILLS10',
          guestState: 'Uttarakhand',
        },
      });
      expect(intraQuote.status()).toBe(200);
      const qIntra = await intraQuote.json();
      expect(qIntra.ecoMode).toBe('SECTION_9_5');
      expect(qIntra.cgstAmount).toBeGreaterThan(0);
      expect(qIntra.sgstAmount).toBeGreaterThan(0);
      expect(qIntra.igstAmount).toBe(0);

      const interQuote = await request.post(`${API_BASE}/api/v1/bookings/quote`, {
        data: {
          unitId: room1Id,
          checkIn: '2029-04-10',
          checkOut: '2029-04-12',
          adults: 2,
          children: 0,
          mealPlanId: null,
          couponCode: 'HILLS10',
          guestState: 'Karnataka',
        },
      });
      expect(interQuote.status()).toBe(200);
      const qInter = await interQuote.json();
      expect(qInter.igstAmount).toBe(qInter.gstAmount);
      expect(qInter.cgstAmount).toBe(0);

      const nainiRes = await request.get(`${API_BASE}/api/v1/properties/deodar-crest-nainital`);
      const nainiDetail = (await nainiRes.json()) as { units: { id: string; unitType: string }[] };
      const sec52Quote = await request.post(`${API_BASE}/api/v1/bookings/quote`, {
        data: {
          unitId: nainiDetail.units.find((u) => u.unitType === 'ROOM')!.id,
          checkIn: '2029-04-10',
          checkOut: '2029-04-12',
          adults: 2,
          children: 0,
          mealPlanId: null,
          couponCode: null,
        },
      });
      expect((await sec52Quote.json()).ecoMode).toBe('SECTION_52');

      // 4. Simultaneous 2-User Hold Race + Missing/Replay Idempotency-Key
      const missingKeyRes = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${guest1Jwt}` },
        data: { unitId: room1Id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 2, children: 0, pets: 0 },
      });
      expect(missingKeyRes.status()).toBe(400);

      const keyA = `race-a-${Date.now()}`;
      const keyB = `race-b-${Date.now()}`;
      const [race1, race2] = await Promise.all([
        request.post(`${API_BASE}/api/v1/bookings/hold`, {
          headers: { Authorization: `Bearer ${guest1Jwt}`, 'Idempotency-Key': keyA },
          data: { unitId: room1Id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 2, children: 0, pets: 0 },
        }),
        request.post(`${API_BASE}/api/v1/bookings/hold`, {
          headers: { Authorization: `Bearer ${guest2Jwt}`, 'Idempotency-Key': keyB },
          data: { unitId: room1Id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 2, children: 0, pets: 0 },
        }),
      ]);
      const statuses = [race1.status(), race2.status()].sort();
      expect(statuses).toEqual([201, 409]);
      const winnerRes = race1.status() === 201 ? race1 : race2;
      const winnerJwt = race1.status() === 201 ? guest1Jwt : guest2Jwt;
      const winnerKey = race1.status() === 201 ? keyA : keyB;
      const hold1 = (await winnerRes.json()) as {
        bookingId: string;
        bookingCode: string;
        razorpayOrderId: string;
        amountInPaise: number;
      };

      // Idempotency replay returns exact same hold without 409
      const replayHold = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${winnerJwt}`, 'Idempotency-Key': winnerKey },
        data: { unitId: room1Id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 2, children: 0, pets: 0 },
      });
      expect([200, 201]).toContain(replayHold.status());
      expect((await replayHold.json()).bookingCode).toBe(hold1.bookingCode);

      // 5. Webhook Tamper (401) + 3x Replay Idempotency -> Invoice /invoice alias & /invoice/pdf
      const hookBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: `pay_audit_${Date.now()}`,
              order_id: hold1.razorpayOrderId,
              amount: hold1.amountInPaise,
              currency: 'INR',
            },
          },
        },
      });
      const validSig = createHmac('sha256', WEBHOOK_SECRET).update(hookBody).digest('hex');
      const tamperedHook = await request.post(`${API_BASE}/api/v1/webhooks/razorpay`, {
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': 'deadbeef0000' },
        data: hookBody,
      });
      expect(tamperedHook.status()).toBe(401);

      for (let i = 0; i < 3; i += 1) {
        const okHook = await request.post(`${API_BASE}/api/v1/webhooks/razorpay`, {
          headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': validSig },
          data: hookBody,
        });
        expect(okHook.status()).toBe(200);
      }

      const invAlias = await request.get(`${API_BASE}/api/v1/bookings/${hold1.bookingCode}/invoice`, {
        headers: { Authorization: `Bearer ${winnerJwt}` },
      });
      expect(invAlias.status()).toBe(200);
      expect((await invAlias.body()).subarray(0, 4).toString('ascii')).toBe('%PDF');

      // 6. Leaf-Unit Room 1 Booked -> Entire Villa 409, Room 2 Bookable (201), Same-Day Turnover [2029-04-12, 2029-04-14) Bookable (201) + simulate-success + signed private storage
      const villaBlocked = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${guest1Jwt}`, 'Idempotency-Key': `villa-blk-${Date.now()}` },
        data: { unitId: nandaVilla.id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 4, children: 0, pets: 0 },
      });
      expect(villaBlocked.status()).toBe(409);

      const room2Hold = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${guest1Jwt}`, 'Idempotency-Key': `r2-ok-${Date.now()}` },
        data: { unitId: room2Id, checkIn: '2029-04-10', checkOut: '2029-04-12', adults: 2, children: 0, pets: 0 },
      });
      expect(room2Hold.status()).toBe(201);

      const turnoverHold = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${guest2Jwt}`, 'Idempotency-Key': `turn-${Date.now()}` },
        data: { unitId: room1Id, checkIn: '2029-04-12', checkOut: '2029-04-14', adults: 2, children: 0, pets: 0 },
      });
      expect(turnoverHold.status()).toBe(201);
      const turnData = (await turnoverHold.json()) as { bookingCode: string };

      const simRes = await request.post(`${API_BASE}/api/v1/dev/payments/simulate-success`, {
        headers: { Authorization: `Bearer ${guest2Jwt}` },
        data: { bookingCode: turnData.bookingCode },
      });
      expect(simRes.status()).toBe(200);
      expect((await simRes.json()).status).toBe('CONFIRMED');

      // Dev private storage signed URL verification (valid 200 vs tampered sig 403/401)
      const kycUp = await request.post(`${API_BASE}/api/v1/bookings/${hold1.bookingCode}/kyc`, {
        headers: { Authorization: `Bearer ${winnerJwt}` },
        multipart: {
          guestName: 'Matrix Audit Guest',
          idType: 'AADHAAR',
          foreignNational: 'false',
          file: { name: 'aadhaar.png', mimeType: 'image/png', buffer: TINY_PNG_BUFFER },
        },
      });
      expect(kycUp.status()).toBe(201);
      const kycId = (await kycUp.json()).id as string;

      const adminLogin2 = await request.post(`${API_BASE}/api/v1/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      const adminJwt2 = ((await adminLogin2.json()) as { accessToken: string }).accessToken;
      const signedRes = await request.get(`${API_BASE}/api/v1/ops/kyc/${kycId}/signed-url`, {
        headers: { Authorization: `Bearer ${adminJwt2}` },
      });
      expect(signedRes.status()).toBe(200);
      const signedUrl = (await signedRes.json()).url as string;
      const dlOk = await request.get(signedUrl);
      expect(dlOk.status()).toBe(200);
      const dlTampered = await request.get(signedUrl.slice(0, -4) + '0000');
      expect([401, 403]).toContain(dlTampered.status());
    } finally {
      cleanupSyntheticBookingsByPhones([phone1, phone2]);
      resetOtpRedisKeys(phone1);
      resetOtpRedisKeys(phone2);
    }
  });

  test('Phase 3 & 4B: Guest Storefront Full Controls, Lightbox Keys, Filter Race, Empty Shift, Checkout Email Validation & Downloads', async ({
    browser,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile-chromium';
    const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const ctxOpts = isMobile ? { viewport, hasTouch: true, isMobile: true } : { viewport };

    const guestPhone = '+919900030011';
    cleanupSyntheticBookingsByPhones([guestPhone, '+919900010001', '+919900020002']);
    resetOtpRedisKeys(guestPhone);

    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const monitor = attachStrictMonitor(page, 'guest-ui');

    try {
      // Isolated context with serviceWorkers blocked so Playwright page.route deterministically tests 502 Retry & Retry Search without NGSW bypassing
      const retryCtx = await browser.newContext({ ...ctxOpts, serviceWorkers: 'block' });
      const retryPage = await retryCtx.newPage();
      const retryMonitor = attachStrictMonitor(retryPage, 'retry-ui');
      try {
        const propEndpointMatcher = (url: URL) => url.pathname === '/api/v1/properties';
        let homeFailOnce = true;
        await retryPage.route(propEndpointMatcher, async (route) => {
          if (homeFailOnce && route.request().method() === 'GET') {
            homeFailOnce = false;
            await route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad Gateway' });
            return;
          }
          await route.continue();
        });
        retryMonitor.allowNextHttpError((url, status) => url.endsWith('/api/v1/properties') && status === 502);
        await retryPage.goto(`${WEB_BASE}/`);
        await expect(retryPage.getByRole('button', { name: 'Retry' })).toBeVisible();
        await expect(retryPage.locator('body')).not.toContainText('Http failure response');
        retryMonitor.allowNextHttpError(() => false);
        await retryPage.getByRole('button', { name: 'Retry' }).click();
        await retryPage.waitForLoadState('networkidle');
        await retryPage.unroute(propEndpointMatcher);

        await retryPage.goto(`${WEB_BASE}/stays/mukteshwar?checkIn=2029-06-10&checkOut=2029-06-12&adults=2`);
        await retryPage.waitForLoadState('networkidle');
        let staysFailOnce = true;
        await retryPage.route(propEndpointMatcher, async (route) => {
          if (staysFailOnce && route.request().method() === 'GET') {
            staysFailOnce = false;
            await route.fulfill({ status: 502, contentType: 'text/plain', body: 'Bad Gateway' });
            return;
          }
          await route.continue();
        });
        retryMonitor.allowNextHttpError((url, status) => url.includes('/api/v1/properties') && status === 502);
        await retryPage.getByTestId('chip-snow').click();
        await expect(retryPage.getByRole('button', { name: 'Retry Search' })).toBeVisible();
        await expect(retryPage.getByTestId('stays-error-banner')).not.toContainText('Http failure response');
        retryMonitor.allowNextHttpError(() => false);
        await retryPage.getByRole('button', { name: 'Retry Search' }).click();
        await retryPage.waitForLoadState('networkidle');
        await retryPage.unroute(propEndpointMatcher);
        retryMonitor.assertClean('retry-ui');
      } finally {
        await retryCtx.close();
      }

      await page.goto(`${WEB_BASE}/`);
      await page.waitForLoadState('networkidle');

      await expect(page.getByTestId('search-city-input')).toBeVisible();
      await assertViewportAndImages(page, `${testInfo.project.name}-home`);

      // Test SearchPill city dropdown suggestion + unified date calendar + guest steppers + pets
      await page.getByTestId('search-city-input').focus();
      await page.getByRole('button', { name: /Almora Uttarakhand/i }).click();
      await expect(page.getByTestId('search-city-input')).toHaveValue('Almora');
      await selectDateRangeInCalendar(page, 'search-open-calendar-btn', '2029-06-10', '2029-06-12');
      await expect(page.getByTestId('search-checkin-display')).toContainText('10 Jun 2029');
      await expect(page.getByTestId('search-checkout-display')).toContainText('12 Jun 2029');
      await page.getByTestId('search-adults-input').fill('2');
      await page.getByTestId('search-children-input').fill('1');
      await page.getByTestId('search-pets-input').fill('0');

      // Test ALL 9 Experience chips on Home cleanly
      for (const chip of ['snow', 'fireplace', 'forest', 'chef', 'petFriendly', 'riverside', 'corbett', 'groups', 'all']) {
        await page.getByTestId(`exp-chip-${chip}`).click();
      }
      await page.waitForLoadState('networkidle');

      // Test VillaCard ultra-mini dots, hover video preview, touch swipe, save toggle, share toast + dismiss 'x', footer & header links
      const firstCard = page.getByTestId('villa-card').first();
      await expect(firstCard).toBeVisible();
      await expect(firstCard.getByTestId('card-mini-dots')).toBeVisible();
      if (!isMobile) {
        await firstCard.locator('a').first().hover();
        await expect(firstCard.locator('video')).toBeVisible();
      }
      await firstCard.evaluate((card) => {
        const box = card.querySelector('.aspect-\\[4\\/3\\]');
        if (!box) return;
        const start = new Event('touchstart', { bubbles: true }) as unknown as Record<string, unknown>;
        start['changedTouches'] = [{ clientX: 240 }];
        box.dispatchEvent(start as unknown as Event);
        const end = new Event('touchend', { bubbles: true }) as unknown as Record<string, unknown>;
        end['changedTouches'] = [{ clientX: 120 }];
        box.dispatchEvent(end as unknown as Event);
      });
      await expect(firstCard.getByTestId('card-mini-dots').locator('span').nth(1)).toHaveClass(/w-3/);
      const saveBtn = firstCard.getByTestId('card-save-btn');
      await saveBtn.click();
      await expect(saveBtn).toHaveAttribute('aria-pressed', 'true');
      await saveBtn.click();
      await expect(saveBtn).toHaveAttribute('aria-pressed', 'false');
      await firstCard.getByTestId('card-share-btn').click();
      const toastItem = page.getByTestId('toast-item').first();
      await expect(toastItem).toBeVisible();
      await toastItem.getByRole('button', { name: 'Dismiss notification' }).click();
      await expect(page.getByTestId('guest-footer-whatsapp')).toHaveAttribute('href', /wa\.me/);
      await expect(page.getByRole('link', { name: 'Explore All Estates' })).toHaveAttribute('href', '/stays/all');
      await expect(page.getByRole('link', { name: 'List Your Home (Homeowners)' })).toHaveAttribute('href', /\/partner\/login.*owner/);
      await expect(page.getByRole('link', { name: 'Partner & Estate Portal' })).toHaveAttribute('href', /\/partner\/login/);
      if (!isMobile) {
        const nav = page.getByRole('navigation', { name: 'Primary navigation' });
        await expect(nav.getByRole('link', { name: 'Destinations' })).toHaveCount(0);
        await expect(nav.getByRole('link', { name: 'Collections' })).toHaveCount(0);
        await expect(nav.getByRole('link', { name: 'The Experience' })).toHaveCount(0);
        await expect(nav.getByRole('link', { name: 'List Your Home' })).toHaveCount(0);
        await expect(nav.getByRole('link', { name: 'WhatsApp Concierge' })).toHaveAttribute('href', /wa\.me/);
        await expect(firstCard.locator('span.rounded-full', { hasText: /Valley|Conservatory|Stove|Wi-Fi|Pool/i })).toHaveCount(0);
        const hubLink = page.locator('a[href="/stays/nainital"]').first();
        await expect(hubLink).toBeVisible();
        await hubLink.click();
        await expect(page).toHaveURL(/\/stays\/nainital/);
        await page.waitForLoadState('networkidle');
      }

      // Empty state test on Kanatal -> flexible dates +/- 2 + WhatsApp Concierge
      await page.goto(`${WEB_BASE}/stays/kanatal?checkIn=2029-06-10&checkOut=2029-06-12&adults=2`);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('empty-search-state')).toBeVisible();
      await page.getByTestId('flexible-dates-minus2').click();
      await expect(page).toHaveURL(/checkIn=2029-06-08/);
      await page.getByTestId('flexible-dates-plus2').click();
      await expect(page).toHaveURL(/checkIn=2029-06-10/);
      await expect(page.getByTestId('whatsapp-concierge-btn').first()).toHaveAttribute('href', /wa\.me/);
      await assertViewportAndImages(page, `${testInfo.project.name}-empty-stays`);

      // Navigate back to Home -> Submit Search for Mukteshwar (2 adults) -> Test Stays Retry, map toggle, ALL chips & ALL More Filters
      await page.goto(`${WEB_BASE}/`);
      await page.waitForLoadState('networkidle');
      await page.getByTestId('search-city-input').fill('Mukteshwar');
      await selectDateRangeInCalendar(page, 'search-open-calendar-btn', '2029-06-10', '2029-06-12');
      await page.getByTestId('search-adults-input').fill('2');
      await page.getByTestId('search-submit-btn').click();
      await expect(page).toHaveURL(/\/stays\/mukteshwar/);
      await page.waitForLoadState('networkidle');

      await page.getByTestId('stays-map-toggle').click();
      await expect(page.locator('a', { hasText: 'Google Maps Pin' }).first()).toHaveAttribute('href', /maps\.google\.com/);
      await expect(page.locator('a', { hasText: 'View →' }).first()).toBeVisible();
      await page.getByTestId('stays-map-toggle').click();

      for (const tid of ['chip-snow', 'chip-fireplace', 'chip-chef', 'chip-entire-villa']) {
        await page.getByTestId(tid).click();
        await page.getByTestId(tid).click();
      }
      await page.getByRole('button', { name: 'Pet-Friendly', exact: true }).click();
      await page.getByRole('button', { name: 'Pet-Friendly', exact: true }).click();

      await page.getByTestId('stays-more-filters-btn').click();
      await expect(page.getByTestId('filter-adults-input')).toBeHidden();
      await page.getByTestId('stays-more-filters-btn').click();
      await expect(page.getByTestId('filter-adults-input')).toBeVisible();
      await selectDateRangeInCalendar(page, 'stays-open-calendar-btn', '2029-06-10', '2029-06-12');
      await expect(page.getByTestId('stays-checkin-display')).toContainText('10 Jun 2029');
      await expect(page.getByTestId('stays-checkout-display')).toContainText('12 Jun 2029');
      await page.getByTestId('filter-adults-input').fill('2');
      await page.getByTestId('filter-children-input').fill('0');
      await page.getByTestId('filter-pets-input').fill('0');
      await selectLuxuryOption(page, 'filter-bedrooms-select', { index: 1 });
      await selectLuxuryOption(page, 'filter-bedrooms-select', { index: 0 });
      await page.getByTestId('filter-maxprice-input').fill('95000');
      await page.getByTestId('filter-pool-checkbox').check();
      await page.getByTestId('filter-pool-checkbox').uncheck();
      await page.getByTestId('filter-pet-checkbox').check();
      await page.getByTestId('filter-pet-checkbox').uncheck();
      await page.getByTestId('filter-lawn-checkbox').check();
      await page.getByTestId('filter-lawn-checkbox').uncheck();
      await page.getByTestId('filter-wifi-checkbox').check();
      await selectLuxuryOption(page, 'stays-sort-select', { value: 'priceAsc' });
      await page.getByTestId('filter-apply-btn').click();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('a[href*="/villa/nanda-skyglass-mukteshwar"]').first()).toBeVisible();

      // Open PDP
      await page.locator('a[href*="/villa/nanda-skyglass-mukteshwar"]').first().click();
      await expect(page).toHaveURL(/\/villa\/nanda-skyglass-mukteshwar/);
      await page.waitForLoadState('networkidle');
      await assertViewportAndImages(page, `${testInfo.project.name}-pdp`);

      // PDP Share + Wishlist + Google Maps href
      await page.getByTestId('pdp-share-btn').click();
      await page.getByTestId('pdp-wishlist-btn').click();
      await expect(page.getByTestId('pdp-wishlist-btn')).toContainText('Saved');
      await page.getByTestId('pdp-wishlist-btn').click();
      await expect(page.locator('a', { hasText: 'Open in Google Maps ↗' })).toHaveAttribute('href', /maps\.google\.com/);
      await expect(page.locator('a', { hasText: '← All Villas in' })).toHaveAttribute('href', /\/stays\/mukteshwar/);
      if (isMobile) {
        await expect(page.getByRole('link', { name: 'WhatsApp Concierge' }).last()).toHaveAttribute('href', /wa\.me/);
      }

      await page.getByRole('button', { name: 'Open photo 2 of Nanda Skyglass Chalet' }).click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toBeVisible();
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b2 \/ \d+/);
      await page.getByTestId('lightbox-close-btn').click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toBeHidden();

      // Lightbox controls + thumbnail strip + touch swipe + keyboard arrows + Escape
      await page.getByTestId('pdp-view-all-photos-btn').click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toBeVisible();
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b1 \/ \d+/);
      await page.getByTestId('lightbox-next-btn').click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b2 \/ \d+/);
      await page.getByTestId('lightbox-prev-btn').click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b1 \/ \d+/);
      await page.getByTestId('pdp-lightbox-modal').getByRole('button', { name: /View photo 3/i }).click();
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b3 \/ \d+/);
      await page.getByTestId('pdp-lightbox-modal').evaluate((el) => {
        const stage = el.querySelector('.flex-1') ?? el;
        const startEv = new Event('touchstart', { bubbles: true }) as unknown as Record<string, unknown>;
        startEv['changedTouches'] = [{ clientX: 280 }];
        stage.dispatchEvent(startEv as unknown as Event);
        const endEv = new Event('touchend', { bubbles: true }) as unknown as Record<string, unknown>;
        endEv['changedTouches'] = [{ clientX: 140 }];
        stage.dispatchEvent(endEv as unknown as Event);
      });
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b4 \/ \d+/);
      await page.keyboard.press('ArrowLeft');
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b3 \/ \d+/);
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('pdp-lightbox-modal')).toContainText(/\b4 \/ \d+/);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('pdp-lightbox-modal')).toBeHidden();

      // House rules toggle + PDP stay inputs + meal plan card/select/diet counts
      await page.getByTestId('pdp-house-rules-toggle').click();
      await expect(page.getByTestId('pdp-house-rules-panel')).toBeVisible();
      await page.getByTestId('pdp-house-rules-toggle').click();

      await selectDateRangeInCalendar(page, 'pdp-open-calendar-btn', '2029-06-10', '2029-06-12');
      await expect(page.getByTestId('pdp-checkin-display')).toContainText('10 Jun 2029');
      await expect(page.getByTestId('pdp-checkout-display')).toContainText('12 Jun 2029');
      await page.getByTestId('pdp-adults-input').fill('2');
      await page.getByTestId('pdp-children-input').fill('0');
      await page.getByTestId('pdp-pets-input').fill('0');

      await page.getByTestId('meal-plan-toggle').click();
      const mealListbox = page.getByTestId('meal-plan-toggle-listbox');
      const mealOpts = mealListbox.getByRole('option');
      if ((await mealOpts.count()) > 1) {
        await mealOpts.nth(1).click();
        await expect(page.getByTestId('pdp-veg-adults')).toBeVisible();
        await page.getByTestId('pdp-veg-adults').fill('1');
        await page.getByTestId('pdp-nonveg-adults').fill('1');
        await page.getByTestId('pdp-jain-adults').fill('0');
      } else {
        await page.keyboard.press('Escape');
      }

      // Invalid coupon negative test -> valid coupon HILLS10
      monitor.allowNextHttpError((url, status) => url.includes('/api/v1/bookings/quote') && status === 400);
      await page.getByTestId('coupon-code-input').fill('INVALID99');
      await page.getByTestId('coupon-apply-btn').click();
      await expect(page.getByTestId('quote-error-banner')).toBeVisible();
      monitor.allowNextHttpError(() => false);

      await page.getByTestId('coupon-code-input').fill('HILLS10');
      await page.getByTestId('coupon-apply-btn').click();
      await expect(page.getByTestId('quote-breakdown')).toContainText('HILLS10');

      // IGST billing state -> meal package card click -> room selection -> Checkout
      await selectLuxuryOption(page, 'pdp-guest-state-select', { value: 'Karnataka' });
      await expect(page.getByTestId('quote-breakdown')).toContainText('IGST');
      await selectLuxuryOption(page, 'pdp-guest-state-select', { index: 0 });
      const mealCardBtn = page.getByRole('button', { name: /Veg ₹/i }).first();
      if (await mealCardBtn.isVisible()) {
        await mealCardBtn.click();
      }
      const roomBtn = page.locator('[data-testid^="unit-option-room-"]:not([disabled])').first();
      await roomBtn.click();
      await page.waitForLoadState('networkidle');

      if (isMobile && (await page.getByTestId('mobile-reserve-btn').isVisible())) {
        await page.getByTestId('mobile-reserve-btn').click();
      } else {
        await page.getByTestId('proceed-to-pay-btn').click();
      }
      await expect(page).toHaveURL(/\/checkout\/new/);
      await page.waitForLoadState('networkidle');

      // Checkout OTP wrong attempt -> valid OTP
      await page.getByTestId('checkout-phone-input').fill(guestPhone);
      await page.getByTestId('checkout-send-otp-btn').click();
      await expect(page.getByTestId('checkout-otp-input')).toBeVisible();
      const otpCode = await readOtpFromRedis(guestPhone);
      monitor.allowNextHttpError((url, status) => url.includes('/api/v1/auth/otp/verify') && status === 401);
      await page.getByTestId('checkout-otp-input').fill('000000');
      await page.getByTestId('checkout-verify-otp-btn').click();
      await expect(page.getByTestId('checkout-error')).toBeVisible();
      monitor.allowNextHttpError(() => false);

      await page.getByTestId('checkout-otp-input').fill(otpCode);
      await page.getByTestId('checkout-verify-otp-btn').click();
      await expect(page.getByTestId('proceed-to-pay-btn')).toBeEnabled();

      // ISS-060 live verify: invalid email validation prevents hold POST
      await page.getByTestId('checkout-guest-name-input').fill('Devika Pant');
      await page.getByTestId('checkout-guest-email-input').fill('bad-email');
      await page.getByTestId('checkout-special-requests').fill('Early heater warm-up');
      await page.getByTestId('proceed-to-pay-btn').click();
      await expect(page.getByTestId('checkout-email-error')).toBeVisible();

      await page.getByTestId('checkout-guest-email-input').fill('devika.pant@example.com');
      const holdPromise = page.waitForResponse((r) => r.url().endsWith('/api/v1/bookings/hold') && r.request().method() === 'POST');
      await page.getByTestId('proceed-to-pay-btn').dblclick();
      const holdRes = await holdPromise;
      expect(holdRes.status()).toBe(201);
      const holdData = (await holdRes.json()) as { bookingCode: string; razorpayOrderId: string; amountInPaise: number };

      // Check countdown timer ticks down
      const t1 = await page.getByTestId('hold-countdown-timer').textContent();
      await page.waitForTimeout(1200);
      const t2 = await page.getByTestId('hold-countdown-timer').textContent();
      expect(t2).not.toEqual(t1);

      if (!isMobile) {
        // Desktop tests pay-now-confirm-btn -> PENDING polling banner -> signed Razorpay webhook -> auto-CONFIRMED
        await page.getByTestId('pay-now-confirm-btn').click();
        await expect(page).toHaveURL(new RegExp(`/bookings/${holdData.bookingCode}`));
        await expect(page.getByTestId('booking-pending-banner')).toBeVisible();
        const webhookPayload = JSON.stringify({
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: `pay_live_${Date.now()}`,
                order_id: holdData.razorpayOrderId,
                amount: holdData.amountInPaise,
                status: 'captured',
              },
            },
          },
        });
        const sig = createHmac('sha256', WEBHOOK_SECRET).update(webhookPayload).digest('hex');
        const whRes = await page.request.post(`${API_BASE}/api/v1/webhooks/razorpay`, {
          headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': sig },
          data: webhookPayload,
        });
        expect(whRes.status()).toBe(200);
        await expect(page.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 10_000 });
      } else {
        // Mobile tests dev-simulate-payment-btn -> immediate CONFIRMED
        await page.getByTestId('dev-simulate-payment-btn').click();
        await expect(page).toHaveURL(new RegExp(`/bookings/${holdData.bookingCode}`));
        await expect(page.getByTestId('booking-confirmed-banner')).toBeVisible({ timeout: 10_000 });
      }

      const [pdfDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('download-invoice-btn').click(),
      ]);
      const pdfPath = await pdfDownload.path();
      expect(pdfPath).toBeTruthy();
      expect(fs.readFileSync(pdfPath!).subarray(0, 4).toString('ascii')).toBe('%PDF');
      await expect(page.getByTestId('booking-maps-btn')).toHaveAttribute('href', /maps\.google\.com/);

      monitor.allowNextHttpError((url, status) => url.includes('/kyc') && status === 400);
      await page.getByTestId('kyc-guest-name-input').fill('Devika Pant');
      await selectLuxuryOption(page, 'kyc-id-type-select', { value: 'PASSPORT' });
      await page.locator('input[name="foreignNational"]').check();
      await page.getByTestId('kyc-file-input').setInputFiles({
        name: 'bad.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('not-an-image'),
      });
      await page.getByTestId('kyc-submit-btn').click();
      await expect(page.getByTestId('booking-status-error')).toBeVisible();
      monitor.allowNextHttpError(() => false);

      await page.getByTestId('kyc-file-input').setInputFiles({
        name: 'passport.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await page.getByTestId('kyc-submit-btn').click();
      await expect(page.getByTestId('kyc-uploaded-list')).toContainText('Devika Pant');

      // Check GuestShell header logout button -> lands on '/' with Sign In link -> click Sign In -> pure Guest /login
      await expect(page.getByRole('link', { name: 'Explore More Estates →' })).toBeVisible();
      await page.getByTestId('guest-logout-btn').click();
      await expect(page).toHaveURL(`${WEB_BASE}/`);
      await expect(page.getByTestId('guest-login-link')).toBeVisible();
      await page.getByTestId('guest-login-link').click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByTestId('login-tab-password')).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText(/Caretaker|Super Admin|Homeowner/i);
      await expect(page.getByTestId('login-phone-input')).toBeVisible();

      // Sign in as Guest again to test Unauthorized + Missing Checkout Params cleanly
      resetOtpRedisKeys(guestPhone);
      await page.getByTestId('login-phone-input').fill(guestPhone);
      await page.getByTestId('login-otp-submit').click();
      const otpCode2 = await readOtpFromRedis(guestPhone);
      await page.getByTestId('login-otp-input').fill(otpCode2);
      await page.getByTestId('login-otp-submit').click();
      await expect(page).toHaveURL(`${WEB_BASE}/`);
      await page.waitForLoadState('networkidle');

      await page.goto(`${WEB_BASE}/admin/properties`);
      await expect(page).toHaveURL(/\/unauthorized/);
      await expect(page.getByRole('link', { name: 'Haven & Hearth' })).toHaveAttribute('href', '/');
      await page.getByTestId('unauthorized-home-btn').click();
      await expect(page).toHaveURL(`${WEB_BASE}/`);
      await page.waitForLoadState('networkidle');
      await page.goto(`${WEB_BASE}/owner/dashboard`);
      await expect(page).toHaveURL(/\/unauthorized/);
      await page.getByTestId('unauthorized-logout-btn').click();
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole('link', { name: 'Haven & Hearth' })).toHaveAttribute('href', '/');
      await expect(page.getByRole('link', { name: 'Explore Stays →' })).toHaveAttribute('href', '/');

      // Missing Checkout Params recovery card -> Browse Villas link
      await page.goto(`${WEB_BASE}/checkout/expired-or-missing`);
      await expect(page.getByTestId('checkout-missing-params')).toBeVisible();
      await page.getByRole('link', { name: 'Browse Villas' }).click();
      await expect(page).toHaveURL(`${WEB_BASE}/`);
      await page.waitForLoadState('networkidle');

      // Dedicated hold-expired modal & recheck-availability-btn live test on Desktop
      if (!isMobile) {
        const expCtx = await browser.newContext(ctxOpts);
        const expPage = await expCtx.newPage();
        const expMonitor = attachStrictMonitor(expPage, 'hold-expiry');
        try {
          resetOtpRedisKeys(guestPhone);
          const eProp = (await (
            await expPage.request.get(`${API_BASE}/api/v1/properties/nanda-skyglass-mukteshwar`)
          ).json()) as { units: { id: string; unitType: string }[] };
          const eRoomId = eProp.units.find((u) => u.unitType === 'ROOM')!.id;

          await expPage.clock.install({ time: new Date() });
          await expPage.goto(
            `${WEB_BASE}/checkout/new?slug=nanda-skyglass-mukteshwar&unitId=${eRoomId}&checkIn=2029-12-10&checkOut=2029-12-12&adults=2&children=0&pets=0`,
          );
          await expPage.waitForLoadState('networkidle');
          await expPage.getByTestId('checkout-phone-input').fill(guestPhone);
          await expPage.getByTestId('checkout-send-otp-btn').click();
          await expect(expPage.getByTestId('checkout-otp-input')).toBeVisible();
          const eOtp = await readOtpFromRedis(guestPhone);
          await expPage.getByTestId('checkout-otp-input').fill(eOtp);
          await expPage.getByTestId('checkout-verify-otp-btn').click();
          await expect(expPage.getByTestId('proceed-to-pay-btn')).toBeEnabled();

          await expPage.getByTestId('checkout-guest-name-input').fill('Expiry Audit Guest');
          await expPage.getByTestId('checkout-guest-email-input').fill('expiry@example.com');
          const expHoldPromise = expPage.waitForResponse(
            (r) => r.url().endsWith('/api/v1/bookings/hold') && r.request().method() === 'POST',
          );
          await expPage.getByTestId('proceed-to-pay-btn').click();
          expect((await expHoldPromise).status()).toBe(201);
          await expect(expPage.getByTestId('hold-countdown-timer')).toBeVisible();
          await expPage.clock.fastForward('10:05');
          await expect(expPage.getByTestId('hold-expired-modal')).toBeVisible();
          await expPage.getByTestId('recheck-availability-btn').click();
          await expect(expPage).toHaveURL(/\/villa\/nanda-skyglass-mukteshwar/);
          await expPage.waitForLoadState('networkidle');
          expMonitor.assertClean('hold-expiry');
        } finally {
          await expCtx.close();
        }
      }

      monitor.assertClean(testInfo.project.name);
    } finally {
      await ctx.close();
      cleanupSyntheticBookingsByPhones([guestPhone, '+919900010001', '+919900020002']);
      resetOtpRedisKeys(guestPhone);
    }
  });

  test('Phase 3 & 4C: Owner 2-Click Calendar Cells + Payout Downloads, Wrong-Role Button & Caretaker Offline Queue/PWA Sync', async ({
    browser,
    request,
  }) => {
    if (test.info().project.name === 'mobile-chromium') {
      test.skip(true, 'Cross-role Owner/Ops full matrix covered under desktop-chromium; mobile covered in live-fullstack.spec.ts');
    }

    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const opsCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const ownerPage = await ownerCtx.newPage();
    const opsPage = await opsCtx.newPage();
    const ownerMonitor = attachStrictMonitor(ownerPage, 'owner-ui');
    const opsMonitor = attachStrictMonitor(opsPage, 'ops-ui');
    const caretakerPhone = '+919711100205';
    const opsGuestPhone = '+919900030055';
    cleanupSyntheticBookingsByPhones([opsGuestPhone, '+919900010001', '+919900020002']);
    resetOtpRedisKeys(caretakerPhone);
    resetOtpRedisKeys(opsGuestPhone);

    try {
      // Seed an arrival today for an open Nanda Skyglass ROOM so Caretaker offline queue & flush execute cleanly
      const todayIso = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      const outIso = new Date(Date.now() + 5.5 * 3600 * 1000 + 2 * 86400 * 1000).toISOString().slice(0, 10);
      await request.post(`${API_BASE}/api/v1/auth/otp/send`, { data: { phone: opsGuestPhone } });
      const gOtp = await readOtpFromRedis(opsGuestPhone);
      const gAuth = await (
        await request.post(`${API_BASE}/api/v1/auth/otp/verify`, { data: { phone: opsGuestPhone, otp: gOtp } })
      ).json() as { accessToken: string };
      const propJson = await (
        await request.get(`${API_BASE}/api/v1/properties/nanda-skyglass-mukteshwar?checkIn=${todayIso}&checkOut=${outIso}&adults=2`)
      ).json() as {
        units: { id: string; unitType: string }[];
        availableUnitIds?: string[] | null;
      };
      const nandaRoomId =
        propJson.units.find((u) => u.unitType === 'ROOM' && (propJson.availableUnitIds ?? []).includes(u.id))?.id ??
        propJson.units.find((u) => u.unitType === 'ROOM')!.id;
      const opsHoldRes = await request.post(`${API_BASE}/api/v1/bookings/hold`, {
        headers: { Authorization: `Bearer ${gAuth.accessToken}`, 'Idempotency-Key': `ops-offline-${Date.now()}` },
        data: { unitId: nandaRoomId, checkIn: todayIso, checkOut: outIso, adults: 2, children: 0, pets: 0 },
      });
      expect(opsHoldRes.status()).toBe(201);
      const opsHold = (await opsHoldRes.json()) as { bookingCode: string };
      await request.post(`${API_BASE}/api/v1/dev/payments/simulate-success`, {
        headers: { Authorization: `Bearer ${gAuth.accessToken}` },
        data: { bookingCode: opsHold.bookingCode },
      });

      // Owner login -> unauthorized check on /admin -> Dashboard -> 2-Click Calendar -> Payouts
      await ownerPage.goto(`${WEB_BASE}/partner/login`);
      await ownerPage.getByTestId('login-tab-password').click();
      await ownerPage.getByTestId('login-email-input').fill('owner.mukteshwar@homestay.local');
      await ownerPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
      await ownerPage.getByTestId('login-password-submit').click();
      await expect(ownerPage).toHaveURL(/\/owner\/dashboard/);
      await ownerPage.waitForLoadState('networkidle');

      await ownerPage.goto(`${WEB_BASE}/admin/properties`);
      await expect(ownerPage).toHaveURL(/\/unauthorized/);
      await ownerPage.getByTestId('unauthorized-portal-btn').click();
      await expect(ownerPage).toHaveURL(/\/owner\/dashboard/);
      await ownerPage.waitForLoadState('networkidle');

      await ownerPage.getByRole('link', { name: 'Manage Calendar' }).first().click();
      await expect(ownerPage).toHaveURL(/\/owner\/calendar/);
      await expect(ownerPage.getByTestId('owner-cal-weekdays')).toBeVisible();
      await selectLuxuryOption(ownerPage, 'cal-prop-select', { index: 0 });
      await selectLuxuryMonth(ownerPage, 'cal-month-input', '2029-05');
      await expect(ownerPage.getByTestId('cal-day-2029-05-10')).toBeVisible();
      await ownerPage.getByTestId('cal-day-2029-05-10').click();
      await ownerPage.getByTestId('cal-day-2029-05-12').click();
      await expect(ownerPage.getByTestId('owner-block-start-display')).toContainText('10 May 2029');
      await expect(ownerPage.getByTestId('owner-block-end-display')).toContainText('13 May 2029');
      await selectLuxuryOption(ownerPage, 'owner-block-unit', { index: 0 });
      await ownerPage.getByTestId('owner-block-reason').fill('Owner 2-Click Audit Block');
      const blockCreatePromise = ownerPage.waitForResponse(
        (r) => r.url().endsWith('/api/v1/owner/blocks') && r.request().method() === 'POST',
      );
      await ownerPage.getByTestId('owner-block-submit').click();
      expect((await blockCreatePromise).status()).toBe(201);
      await expect(ownerPage.getByTestId('owner-unblock-btn').first()).toBeVisible();
      await Promise.all([
        ownerPage.waitForResponse((r) => r.url().includes('/api/v1/owner/blocks/') && r.request().method() === 'DELETE'),
        ownerPage.getByTestId('owner-unblock-btn').first().click(),
      ]);

      await ownerPage.getByRole('link', { name: 'Payout Statements' }).click();
      await expect(ownerPage).toHaveURL(/\/owner\/payouts/);
      await expect(ownerPage.getByTestId('owner-net-total')).toBeVisible();
      await selectLuxuryMonth(ownerPage, 'payout-month', todayIso.slice(0, 7));
      await expect(ownerPage.getByTestId('owner-net-total')).toBeVisible();
      await ownerPage.waitForLoadState('networkidle');
      const [csvDl] = await Promise.all([
        ownerPage.waitForEvent('download'),
        ownerPage.getByTestId('owner-payout-csv-btn').click(),
      ]);
      expect(fs.statSync((await csvDl.path())!).size).toBeGreaterThan(20);
      const [pdfDl] = await Promise.all([
        ownerPage.waitForEvent('download'),
        ownerPage.getByTestId('owner-payout-pdf-btn').click(),
      ]);
      expect(fs.readFileSync((await pdfDl.path())!).subarray(0, 4).toString('ascii')).toBe('%PDF');

      await expect(ownerPage.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/owner/dashboard');
      await expect(ownerPage.getByRole('link', { name: 'Calendar & Blocks' })).toHaveAttribute('href', '/owner/calendar');
      await expect(ownerPage.getByRole('link', { name: 'Payout Statements' })).toHaveAttribute('href', '/owner/payouts');
      await expect(ownerPage.getByRole('link', { name: 'Storefront' })).toHaveAttribute('href', '/');
      await ownerPage.getByTestId('owner-logout-btn').click();
      await expect(ownerPage).toHaveURL(/\/partner\/login/);

      // Caretaker Ops Today -> Signed URL -> Check-in -> Offline Inspection Queue -> Online Sync -> Departures Link -> Checkout Inspection
      await opsPage.goto(`${WEB_BASE}/partner/login`);
      await opsPage.getByTestId('login-tab-otp').click();
      await opsPage.getByTestId('login-phone-input').fill(caretakerPhone);
      await opsPage.getByTestId('login-otp-submit').click();
      await expect(opsPage.getByTestId('login-otp-input')).toBeVisible();
      const otp = await readOtpFromRedis(caretakerPhone);
      await opsPage.getByTestId('login-otp-input').fill(otp);
      await opsPage.getByTestId('login-otp-submit').click();
      await expect(opsPage).toHaveURL(/\/ops\/today/);
      await assertViewportAndImages(opsPage, 'ops-today-mobile');

      const checkinLink = opsPage.locator(`a[data-testid="ops-checkin-link"][href*="${opsHold.bookingCode}"]`);
      await expect(checkinLink).toBeVisible();
      await checkinLink.click();
      await expect(opsPage).toHaveURL(new RegExp(`/ops/checkin/${opsHold.bookingCode}`));
      await opsPage.locator('#ops-kyc-name').fill('Caretaker Collected Guest');
      await selectLuxuryOption(opsPage, 'ops-kyc-type', { value: 'PASSPORT' });
      await opsPage.locator('#ops-kyc-frro').check();
      await opsPage.locator('#ops-kyc-file').setInputFiles({
        name: 'ops-id.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await opsPage.getByRole('button', { name: 'Upload KYC ID' }).click();
      await expect(opsPage.getByTestId('ops-kyc-signed-url-btn').first()).toBeVisible();
      await opsPage.getByTestId('ops-kyc-signed-url-btn').first().click();
      await expect(opsPage.getByTestId('ops-signed-url-box')).toBeVisible();
      await expect(opsPage.getByTestId('ops-signed-url-box').locator('a')).toHaveAttribute('href', /sig=/);
      await opsPage.getByTestId('ops-kyc-verify-btn').first().click();
      await opsPage.getByTestId('ops-mark-checkin-btn').click();
      await expect(opsPage.locator('body')).toContainText('CHECKED_IN');

      await opsPage.goto(`${WEB_BASE}/ops/checkout/${opsHold.bookingCode}`);
      await expect(opsPage.locator('#ops-insp-photo')).toBeVisible();
      await opsCtx.setOffline(true);
      await opsPage.locator('#ops-insp-photo').setInputFiles({
        name: 'offline-insp.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await opsPage.getByRole('button', { name: 'Upload Inspection Photo' }).click();
      await expect(opsPage.getByTestId('ops-offline-banner')).toBeVisible();

      opsMonitor.allowNextHttpError(() => true);
      await opsPage.getByRole('link', { name: '← Back to Today' }).click();
      await expect(opsPage).toHaveURL(/\/ops\/today/);
      await expect(opsPage.getByTestId('ops-offline-banner')).toBeVisible();
      await expect(opsPage.locator('body')).toContainText('Arrivals (');
      await expect(opsPage.getByTestId('ops-sync-queue-btn')).toBeVisible();
      await opsPage.getByTestId('ops-sync-queue-btn').click();

      const syncPromise = opsPage.waitForResponse(
        (r) => r.url().includes('/inspection-photo') && r.request().method() === 'POST',
      );
      opsMonitor.allowNextHttpError(() => false);
      await opsCtx.setOffline(false);
      expect((await syncPromise).status()).toBe(201);
      await expect(opsPage.getByTestId('ops-sync-queue-btn')).toBeHidden();
      await opsPage.waitForLoadState('networkidle');

      // Switch date via unified single-date calendar to checkOut (outIso) -> verify Departure ops-checkout-link -> complete Checkout inspection
      await selectSingleDateInCalendar(opsPage, 'ops-date-btn', outIso);
      const checkoutLink = opsPage.locator(`a[data-testid="ops-checkout-link"][href*="${opsHold.bookingCode}"]`);
      await expect(checkoutLink).toBeVisible();
      await checkoutLink.click();
      await expect(opsPage).toHaveURL(new RegExp(`/ops/checkout/${opsHold.bookingCode}`));
      await expect(opsPage.getByTestId('ops-insp-signed-url-btn').first()).toBeVisible();
      await opsPage.getByTestId('ops-insp-signed-url-btn').first().click();
      await expect(opsPage.getByTestId('ops-insp-signed-url-box')).toBeVisible();
      await expect(opsPage.getByTestId('ops-insp-signed-url-box').locator('a')).toHaveAttribute('href', /sig=/);
      await expect(opsPage.getByRole('link', { name: 'Homestay Caretaker Ops' })).toHaveAttribute('href', '/ops/today');
      await expect(opsPage.getByRole('link', { name: 'Storefront' })).toHaveAttribute('href', '/');
      for (const label of [
        /All suites inspected/i,
        /Pool, deck/i,
        /All Villa keys/i,
      ]) {
        const cb = opsPage.getByRole('checkbox', { name: label });
        await cb.click();
        await cb.click();
      }
      await opsPage.locator('#ops-linen-count').fill('8');
      const opsDamageCb = opsPage.getByRole('checkbox', { name: /Report property damage/i });
      await opsDamageCb.click();
      await opsPage.locator('#ops-damage-notes').fill('Minor scratch noted during inspection');
      await opsDamageCb.click();
      await opsPage.getByTestId('ops-mark-checkout-btn').click();
      await expect(opsPage.locator('body')).toContainText('COMPLETED');

      await opsPage.getByRole('link', { name: '← Back to Today' }).click();
      await expect(opsPage).toHaveURL(/\/ops\/today/);
      await opsPage.waitForLoadState('networkidle');
      await opsPage.getByRole('main').getByRole('button', { name: 'Sign Out' }).click();
      await expect(opsPage).toHaveURL(/\/partner\/login/);

      // Re-sign-in briefly to also exercise OpsShell header Sign Out (ops-logout-btn)
      resetOtpRedisKeys(caretakerPhone);
      await opsPage.getByTestId('login-tab-otp').click();
      await opsPage.getByTestId('login-phone-input').fill(caretakerPhone);
      await opsPage.getByTestId('login-otp-submit').click();
      await expect(opsPage.getByTestId('login-otp-input')).toBeVisible();
      const otpRe = await readOtpFromRedis(caretakerPhone);
      await opsPage.getByTestId('login-otp-input').fill(otpRe);
      await opsPage.getByTestId('login-otp-submit').click();
      await expect(opsPage).toHaveURL(/\/ops\/today/);
      await opsPage.waitForLoadState('networkidle');
      await opsPage.getByTestId('ops-logout-btn').click();
      await expect(opsPage).toHaveURL(/\/partner\/login/);

      ownerMonitor.assertClean('desktop-owner');
      opsMonitor.assertClean('mobile-ops');
    } finally {
      await ownerCtx.close();
      await opsCtx.close();
      cleanupSyntheticBookingsByPhones([opsGuestPhone, '+919900010001', '+919900020002']);
      resetOtpRedisKeys(caretakerPhone);
      resetOtpRedisKeys(opsGuestPhone);
    }
  });

  test('Phase 3 & 4D: Admin Full Catalog CRUD, Edit Policy Preservation (ISS-058), Pricing/Tax GIST, Manual WA & Settle Modal', async ({
    browser,
    request,
  }) => {
    if (test.info().project.name === 'mobile-chromium') {
      test.skip(true, 'Full Admin CRUD mutation suite executes once under desktop-chromium');
    }

    const tempSlug = `audit-haven-temp-${Date.now()}`;
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    const monitor = attachStrictMonitor(adminPage, 'admin-crud');

    try {
      await adminPage.goto(`${WEB_BASE}/partner/login`);
      await adminPage.getByTestId('login-tab-password').click();
      monitor.allowNextHttpError((url, status) => url.includes('/api/v1/auth/login') && status === 401);
      await adminPage.getByTestId('login-email-input').fill(ADMIN_EMAIL);
      await adminPage.getByTestId('login-password-input').fill('WrongPassword99!');
      await adminPage.getByTestId('login-password-submit').click();
      await expect(adminPage.getByTestId('login-error')).toBeVisible();
      monitor.allowNextHttpError(() => false);
      await adminPage.getByTestId('login-email-input').fill(ADMIN_EMAIL);
      await adminPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
      await adminPage.getByTestId('login-password-submit').click();
      await expect(adminPage).toHaveURL(/\/admin\/properties/);
      await adminPage.waitForLoadState('networkidle');

      // Revisit /partner/login while signed in -> Open Workspace & Tab switches
      await adminPage.goto(`${WEB_BASE}/partner/login`);
      await expect(adminPage.getByTestId('already-signed-in-banner')).toBeVisible();
      await adminPage.getByTestId('login-continue-workspace-btn').click();
      await expect(adminPage).toHaveURL(/\/admin\/properties/);

      // Select Nanda Skyglass -> test New Property reset -> Edit & Verify coordinate/policy preservation (ISS-058 live proof!)
      const nandaCard = adminPage.locator('div.rounded-xl', { hasText: 'Nanda Skyglass Chalet' }).first();
      await nandaCard.getByRole('button', { name: 'Edit' }).click();
      await expect(adminPage.getByRole('button', { name: 'New Property' })).toBeVisible();
      await adminPage.getByRole('button', { name: 'New Property' }).click();
      await expect(adminPage.getByRole('button', { name: 'New Property' })).toBeHidden();
      await nandaCard.getByRole('button', { name: 'Edit' }).click();
      const savePropResPromise = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/admin/properties/') && r.request().method() === 'PUT',
      );
      await adminPage.getByTestId('prop-submit-btn').click();
      const savePropRes = await savePropResPromise;
      expect(savePropRes.status()).toBe(200);
      const updatedBody = (await savePropRes.json()) as {
        latitude: number | null;
        policies: { altitudeFt?: number };
      };
      expect(updatedBody.latitude).not.toBeNull();
      expect(updatedBody.policies.altitudeFt).toBe(7200);

      // Fetch a valid ownerId to create & delete/exercise temporary property + units + meals + media + coupon
      const propsRes = await adminPage.request.get(`${API_BASE}/api/v1/properties`);
      expect(propsRes.status()).toBe(200);
      const loginJson = (await (
        await request.post(`${API_BASE}/api/v1/auth/login`, {
          data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
        })
      ).json()) as { accessToken: string };
      const adminPropsJson = (await (
        await request.get(`${API_BASE}/api/v1/admin/properties`, {
          headers: { Authorization: `Bearer ${loginJson.accessToken}` },
        })
      ).json()) as { content: { ownerId: string }[] };
      const validOwnerId = adminPropsJson.content[0].ownerId;

      await adminPage.getByTestId('prop-owner-id').fill(validOwnerId);
      await adminPage.getByTestId('prop-name').fill('Audit Temp Sanctuary');
      await adminPage.getByTestId('prop-slug').fill(tempSlug);
      await adminPage.locator('input[name="propAddress"]').fill('Bhimtal Ridge');
      const gstCheckbox = adminPage.getByRole('checkbox', { name: /Owner GST Registered/i });
      await gstCheckbox.click();
      await gstCheckbox.click();
      await adminPage.getByTestId('prop-submit-btn').click();
      await adminPage.waitForLoadState('networkidle');

      // Publish toggle on temp property
      const tempCard = adminPage.locator('div.rounded-xl', { hasText: 'Audit Temp Sanctuary' }).first();
      await tempCard.getByRole('button', { name: 'Select' }).click();
      await tempCard.getByRole('button', { name: 'Publish' }).click();

      // Units, Meals & Media tab (scoped strictly to visible tabpanel!)
      await adminPage.getByRole('tab', { name: 'Units, Meals & Media' }).click();
      const unitsTab = adminPage.getByRole('tabpanel');
      await unitsTab.locator('input[name="unitName"]').fill('Temp Room 1');
      await unitsTab.getByRole('button', { name: 'Add Unit' }).click();
      await expect(unitsTab.getByText('Temp Room 1')).toBeVisible();
      await unitsTab.getByRole('button', { name: 'Edit' }).first().click();
      await unitsTab.getByRole('button', { name: 'New Unit' }).click();
      await expect(unitsTab.getByRole('button', { name: 'New Unit' })).toBeHidden();
      await unitsTab.getByRole('button', { name: 'Edit' }).first().click();
      await unitsTab.getByRole('button', { name: 'Update Unit' }).click();
      await expect(unitsTab.getByRole('button', { name: 'Add Unit' })).toBeVisible();
      await unitsTab.getByRole('button', { name: 'Disable' }).first().click();
      await unitsTab.getByRole('button', { name: 'Enable' }).first().click();

      await unitsTab.locator('input[name="mealName"]').fill('Temp Pahadi Platter');
      await unitsTab.getByRole('button', { name: 'Add Meal Plan' }).click();
      await expect(unitsTab.getByText('Temp Pahadi Platter').first()).toBeVisible();
      await unitsTab.getByRole('button', { name: 'Edit' }).last().click();
      await unitsTab.getByRole('button', { name: 'New Plan' }).click();
      await expect(unitsTab.getByRole('button', { name: 'New Plan' })).toBeHidden();
      await unitsTab.getByRole('button', { name: 'Edit' }).last().click();
      await unitsTab.getByRole('button', { name: 'Update Meal Plan' }).click();
      await expect(unitsTab.getByRole('button', { name: 'Add Meal Plan' })).toBeVisible();
      await unitsTab.getByRole('button', { name: 'Disable' }).last().click();
      await unitsTab.getByRole('button', { name: 'Enable' }).last().click();
      await unitsTab.getByTestId('media-file-input').setInputFiles({
        name: 'temp-hero.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await unitsTab.locator('input[name="mediaCaption"]').fill('Temp Hero View');
      await unitsTab.locator('input[name="mediaHero"]').check();
      await Promise.all([
        adminPage.waitForResponse((r) => r.url().includes('/media') && r.request().method() === 'POST'),
        unitsTab.getByRole('button', { name: 'Upload', exact: true }).click(),
      ]);
      await unitsTab.locator('input[name="mediaHero"]').uncheck();
      await unitsTab.getByTestId('media-file-input').setInputFiles({
        name: 'temp-second.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUFFER,
      });
      await Promise.all([
        adminPage.waitForResponse((r) => r.url().includes('/media') && r.request().method() === 'POST'),
        unitsTab.getByRole('button', { name: 'Upload', exact: true }).click(),
      ]);
      await unitsTab.getByRole('button', { name: 'Make Hero' }).first().click();
      await unitsTab.getByRole('button', { name: 'Delete' }).first().click();

      // Coupons tab
      await adminPage.getByRole('tab', { name: 'Promotional Coupons' }).click();
      const cpnTab = adminPage.getByRole('tabpanel');
      const tempCpn = `E2ECPN${Date.now().toString().slice(-4)}`;
      await cpnTab.locator('input[name="couponCode"]').fill(tempCpn);
      await cpnTab.getByRole('button', { name: 'Save Coupon' }).click();
      await expect(cpnTab.getByText(tempCpn)).toBeVisible();
      const cpnRow = cpnTab.locator('div.rounded-xl', { hasText: tempCpn }).first();
      await cpnRow.getByRole('button', { name: 'Edit' }).click();
      await cpnTab.getByRole('button', { name: 'New Coupon' }).click();
      await expect(cpnTab.getByRole('button', { name: 'New Coupon' })).toBeHidden();
      await cpnRow.getByRole('button', { name: 'Edit' }).click();
      await cpnTab.getByRole('button', { name: 'Update Coupon' }).click();
      await cpnRow.getByRole('button', { name: 'Pause' }).click();
      await cpnRow.getByRole('button', { name: 'Activate' }).click();

      // Pricing Overrides (create, 409 overlap check, delete) & Tax Rules (create, edit, New Slab reset, delete)
      await adminPage.getByRole('link', { name: 'Pricing & Tax Rules' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/pricing/);
      await selectLuxuryOption(adminPage, 'pricing-property-select', { index: 0 });
      await expect(adminPage.getByTestId('override-unit-select')).toBeVisible();
      await selectDateRangeInCalendar(adminPage, 'override-dates-btn', '2034-06-01', '2034-06-10');
      await adminPage.locator('#ov-price').fill('19500');
      await adminPage.locator('#ov-min').fill('2');
      await adminPage.locator('#ov-label').fill('E2E Audit Override');
      await adminPage.getByTestId('override-submit-btn').click();
      const ovRow = adminPage.locator('div.rounded-xl', { hasText: 'E2E Audit Override' }).first();
      await expect(ovRow).toBeVisible();

      monitor.allowNextHttpError((url, status) => url.includes('/pricing-overrides') && status === 409);
      await selectDateRangeInCalendar(adminPage, 'override-dates-btn', '2034-06-05', '2034-06-12');
      await adminPage.locator('#ov-label').fill('E2E Audit Overlap');
      await adminPage.getByTestId('override-submit-btn').click();
      await expect(adminPage.locator('[role="alert"]').first()).toBeVisible();
      monitor.allowNextHttpError(() => false);
      await ovRow.getByRole('button', { name: 'Delete' }).click();

      await adminPage.locator('input[name="minTariff"]').fill('0');
      await adminPage.locator('input[name="maxTariff"]').fill('7500');
      await adminPage.locator('input[name="gstPct"]').fill('12');
      await selectDateRangeInCalendar(adminPage, 'tax-dates-btn', '2020-01-01', '2020-12-31');
      await adminPage.locator('input[name="taxDesc"]').fill('E2E Audit Slab');
      await adminPage.getByRole('button', { name: 'Save Tax Slab' }).click();
      const taxRow = adminPage.locator('div.rounded-xl', { hasText: 'E2E Audit Slab' }).first();
      await expect(taxRow).toBeVisible();
      await taxRow.getByRole('button', { name: 'Edit' }).click();
      await expect(adminPage.getByRole('button', { name: 'New Slab' })).toBeVisible();
      await adminPage.locator('input[name="taxDesc"]').fill('E2E Audit Slab Updated');
      await adminPage.getByRole('button', { name: 'Update Tax Slab' }).click();
      const updatedTaxRow = adminPage.locator('div.rounded-xl', { hasText: 'E2E Audit Slab Updated' }).first();
      await expect(updatedTaxRow).toBeVisible();
      await updatedTaxRow.getByRole('button', { name: 'Edit' }).click();
      await adminPage.getByRole('button', { name: 'New Slab' }).click();
      await expect(adminPage.getByRole('button', { name: 'Save Tax Slab' })).toBeVisible();
      await updatedTaxRow.getByRole('button', { name: 'Delete' }).click();
      await adminPage.waitForLoadState('networkidle');

      // Bookings & WhatsApp: Manual WA booking + Copy Payment Link + Keep Booking modal + Cancel + Caretaker assign/remove
      const waGuestPhone = '+919900030077';
      const settleGuestPhone = '+919900030088';
      cleanupSyntheticBookingsByPhones([waGuestPhone, settleGuestPhone]);
      await adminPage.getByRole('link', { name: 'Bookings & WhatsApp' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/bookings/);
      await adminPage.waitForLoadState('networkidle');
      await expect(adminPage.getByTestId('manual-wa-unit')).toBeVisible();
      await expect(adminPage.getByTestId('manual-wa-submit')).toBeDisabled();
      await selectLuxuryOption(adminPage, 'bookings-filter-property', { index: 1 });
      await selectLuxuryOption(adminPage, 'bookings-filter-property', { index: 0 });
      await selectLuxuryOption(adminPage, 'manual-wa-prop', { index: 0 });
      await selectLuxuryOption(adminPage, 'manual-wa-unit', { index: 0 });
      await adminPage.getByTestId('manual-wa-phone').fill(waGuestPhone);
      await adminPage.locator('#wa-name').fill('Admin Modal Audit Guest');
      await selectDateRangeInCalendar(adminPage, 'manual-wa-dates-btn', '2029-10-10', '2029-10-12');
      await expect(adminPage.getByTestId('manual-wa-submit')).toBeEnabled();
      await adminPage.locator('#wa-adults').fill('2');
      await adminPage.getByTestId('manual-wa-ttl').fill('180');
      await adminPage.getByTestId('manual-wa-submit').click();
      await expect(adminPage.getByTestId('manual-wa-payment-link')).toBeVisible();
      await adminPage.getByRole('button', { name: 'Copy Payment Link' }).click();
      const holdCodeText = (await adminPage.getByTestId('manual-wa-payment-link').textContent()) ?? '';
      const waCodeMatch = /HS-[A-Z0-9]+/.exec(holdCodeText);
      expect(waCodeMatch).toBeTruthy();
      const waBookingCode = waCodeMatch![0];

      // Test Copy & Keep Booking abort modal button, then Confirm Cancellation
      const waRow = adminPage.locator('tr', { hasText: waBookingCode }).first();
      await expect(waRow.getByRole('link', { name: 'Pay Link' })).toHaveAttribute('href', /.+/);
      await waRow.getByRole('button', { name: 'Copy', exact: true }).click();
      await waRow.getByTestId('admin-confirm-offline-btn').click();
      await expect(adminPage.getByTestId('confirm-offline-modal')).toBeVisible();
      await adminPage.getByTestId('confirm-offline-ref-input').fill(`UPI-LIVE-${waBookingCode}`);
      await adminPage.getByTestId('confirm-offline-submit-btn').click();
      await adminPage.waitForLoadState('networkidle');
      await expect(waRow).toContainText('CONFIRMED');
      await expect(waRow).toContainText(`UPI-LIVE-${waBookingCode}`);
      await waRow.getByTestId('admin-cancel-booking-btn').click();
      await expect(adminPage.getByTestId('cancel-confirm-modal')).toBeVisible();
      await adminPage.getByTestId('abort-cancel-btn').click();
      await expect(adminPage.getByTestId('cancel-confirm-modal')).toBeHidden();
      await waRow.getByTestId('admin-cancel-booking-btn').click();
      await adminPage.getByTestId('confirm-cancel-btn').click();
      await adminPage.waitForLoadState('networkidle');

      // Assign & remove temporary caretaker on selected property
      await adminPage.locator('#ct-phone').fill('+919711199999');
      await adminPage.locator('#ct-name').fill('Temp Audit Caretaker');
      await adminPage.getByRole('button', { name: 'Assign Caretaker to Property' }).click();
      const ctCard = adminPage.locator('div.rounded-xl', { hasText: 'Temp Audit Caretaker' }).first();
      await expect(ctCard).toBeVisible();
      await ctCard.getByRole('button', { name: 'Remove' }).click();

      await selectLuxuryOption(adminPage, 'bookings-filter-status', { value: 'CONFIRMED' });
      await adminPage.getByRole('button', { name: 'Refresh' }).click();
      await adminPage.waitForLoadState('networkidle');

      // Seed a CONFIRMED booking on an open unit in currentMonth so Admin Finance confirmSettle (UTR) & CSV/PDF always execute
      const sPropJson = await (await request.get(`${API_BASE}/api/v1/properties/nanda-skyglass-mukteshwar`)).json() as {
        units: { id: string; unitType: string }[];
      };
      const sRoomId = sPropJson.units.find((u) => u.unitType === 'ROOM')!.id;
      const manHoldRes = await request.post(`${API_BASE}/api/v1/admin/bookings/manual`, {
        headers: { Authorization: `Bearer ${loginJson.accessToken}` },
        data: {
          unitId: sRoomId,
          guestPhone: settleGuestPhone,
          guestName: 'Finance Settle Audit Guest',
          checkIn: '2029-11-10',
          checkOut: '2029-11-12',
          adults: 2,
          children: 0,
          pets: 0,
          holdTtlMinutes: 120,
        },
      });
      expect(manHoldRes.status()).toBe(201);
      const manHold = (await manHoldRes.json()) as { bookingCode: string };
      const simRes = await request.post(`${API_BASE}/api/v1/dev/payments/simulate-success`, {
        headers: { Authorization: `Bearer ${loginJson.accessToken}` },
        data: { bookingCode: manHold.bookingCode },
      });
      expect(simRes.status()).toBe(200);

      // Finance & GSTR-8: Abort settle modal -> Real UTR settle -> Monthly GSTR-8 CSV -> Invoices PDF
      await adminPage.getByRole('link', { name: 'Finance & GSTR-8' }).click();
      await expect(adminPage).toHaveURL(/\/admin\/finance/);
      await adminPage.waitForLoadState('networkidle');
      const currentMonth = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 7);
      await selectLuxuryMonth(adminPage, 'fin-month', currentMonth);
      await adminPage.waitForLoadState('networkidle');

      await expect(adminPage.getByTestId('admin-settle-btn').first()).toBeVisible();
      await adminPage.getByTestId('admin-settle-btn').first().click();
      await expect(adminPage.getByTestId('settle-modal')).toBeVisible();
      await adminPage.getByTestId('abort-settle-btn').click();
      await expect(adminPage.getByTestId('settle-modal')).toBeHidden();

      await adminPage.getByTestId('admin-settle-btn').first().click();
      await adminPage.getByTestId('settle-utr-input').fill('NEFT-E2E-2026-AUDIT');
      await adminPage.getByTestId('confirm-settle-btn').click();
      await expect(adminPage.locator('body')).toContainText('NEFT-E2E-2026-AUDIT');

      await adminPage.getByRole('tab', { name: /Monthly GSTR-8/i }).click();
      const gstrCsvPromise = adminPage.waitForResponse(
        (res) => res.url().includes('/api/v1/admin/finance/gstr8') && res.url().includes('format=csv'),
      );
      await adminPage.getByTestId('gstr8-csv-btn').click();
      expect((await gstrCsvPromise).status()).toBe(200);

      await adminPage.getByRole('tab', { name: /Sequential FY Invoices/i }).click();
      const invPdfPromise = adminPage.waitForResponse(
        (res) => res.url().includes('/api/v1/admin/finance/invoices/') && res.url().endsWith('/pdf'),
      );
      await adminPage.getByTestId('admin-invoice-pdf-btn').first().click();
      expect((await invPdfPromise).status()).toBe(200);

      await adminPage.getByRole('link', { name: 'Storefront' }).click();
      await expect(adminPage).toHaveURL(`${WEB_BASE}/`);
      await adminPage.waitForLoadState('networkidle');
      await expect(adminPage.getByTestId('guest-portal-link')).toBeVisible();
      await adminPage.getByTestId('guest-portal-link').click();
      await expect(adminPage).toHaveURL(/\/admin\/properties/);
      await expect(adminPage.getByTestId('prop-owner-id')).toBeVisible();
      await adminPage.waitForLoadState('networkidle');
      await adminPage.getByTestId('admin-logout-btn').click();
      await expect(adminPage).toHaveURL(/\/partner\/login/);
      await adminPage.getByTestId('login-tab-password').click();
      await adminPage.getByTestId('login-email-input').fill(ADMIN_EMAIL);
      await adminPage.getByTestId('login-password-input').fill(ADMIN_PASSWORD);
      await adminPage.getByTestId('login-password-submit').click();
      await expect(adminPage).toHaveURL(/\/admin\/properties/);
      await expect(adminPage.getByTestId('prop-owner-id')).toBeVisible();
      await adminPage.waitForLoadState('networkidle');
      await adminPage.goto(`${WEB_BASE}/partner/login`);
      await expect(adminPage.getByTestId('login-switch-account-btn')).toBeVisible();
      await adminPage.getByTestId('login-switch-account-btn').click();
      await adminPage.getByTestId('login-tab-otp').click();
      await expect(adminPage.getByTestId('login-phone-input')).toBeVisible();

      monitor.assertClean('admin-crud');
    } finally {
      await adminCtx.close();
      cleanupSyntheticBookingsByPhones(['+919900030077', '+919900030088']);
      cleanupTempPropertySlugPrefix('audit-haven-temp-');
      runPsql("DELETE FROM users WHERE phone LIKE '+9199000%' OR phone LIKE '+919711199%';");
    }
  });
});
