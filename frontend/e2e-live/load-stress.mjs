import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

const API_TARGET = (() => {
  const raw = process.env['LOAD_TEST_API_BASE'] ?? 'http://127.0.0.1:8080';
  const parsed = new URL(raw);
  const isLoopback =
    parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error(`Refusing non-loopback insecure load test URL: ${raw}`);
  }
  return parsed;
})();

function apiRequest(endpointPath, init = {}) {
  const target = new URL(endpointPath, API_TARGET);
  const transport = target.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(
      target,
      { method: init.method ?? 'GET', headers: init.headers ?? {} },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const status = res.statusCode ?? 500;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            async json() {
              return JSON.parse(buf.toString('utf8'));
            },
            async arrayBuffer() {
              return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
            },
          });
        });
      },
    );
    req.on('error', reject);
    if (init.body) {
      req.write(init.body);
    }
    req.end();
  });
}

function readEnvValue(key, fallback) {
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

function formatIstDate(offsetDays) {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400 * 1000;
  const d = new Date(istMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function runPool(totalCount, concurrency, workerFn) {
  let cursor = 0;
  const results = new Array(totalCount);
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= totalCount) return;
      results[idx] = await workerFn(idx);
    }
  });
  await Promise.all(workers);
  return results;
}

async function otpLoginAsStressGuest(phone) {
  const norm = `+91${phone.replace(/\D/g, '').slice(-10)}`;
  execFileSync('docker', [
    'exec',
    'homestay-redis',
    'redis-cli',
    'DEL',
    `otp:code:${norm}`,
    `otp:ratelimit:${norm}`,
    `otp:attempts:${norm}`,
  ]);
  const sendRes = await apiRequest('/api/v1/auth/otp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  if (!sendRes.ok) {
    throw new Error(`OTP send failed (${sendRes.status}) for ${phone}`);
  }
  const hashed = execFileSync(
    'docker',
    ['exec', 'homestay-redis', 'redis-cli', 'GET', `otp:code:${norm}`],
    { encoding: 'utf8' },
  ).trim();
  let otp = '';
  if (/^\d{6}$/.test(hashed)) {
    otp = hashed;
  } else {
    const target = hashed.toLowerCase();
    for (let n = 0; n < 1_000_000; n += 1) {
      const c = String(n).padStart(6, '0');
      if (createHash('sha256').update(c).digest('hex') === target) {
        otp = c;
        break;
      }
    }
  }
  if (!otp) throw new Error(`Could not resolve OTP for ${norm}`);
  const verifyRes = await apiRequest('/api/v1/auth/otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp }),
  });
  if (!verifyRes.ok) {
    throw new Error(`OTP verify failed (${verifyRes.status}) for ${phone}`);
  }
  const json = await verifyRes.json();
  return json.accessToken;
}

function cleanupStressUsersAndHolds(phones, checkIn, checkOut) {
  const quoted = phones.map((p) => `'${p}'`).join(', ');
  const sql = `
    DELETE FROM bookings WHERE guest_id IN (SELECT id FROM users WHERE phone IN (${quoted}));
    DELETE FROM users WHERE phone IN (${quoted});
  `;
  execFileSync('docker', ['exec', 'homestay-postgres', 'psql', '-U', 'homestay', '-d', 'homestay', '-c', sql]);

  const startMs = Date.parse(`${checkIn}T00:00:00Z`);
  const endMs = Date.parse(`${checkOut}T00:00:00Z`);
  const lockKeys = [];
  for (let ms = startMs; ms < endMs; ms += 86400 * 1000) {
    const night = new Date(ms).toISOString().slice(0, 10);
    const keysRaw = execFileSync(
      'docker',
      ['exec', 'homestay-redis', 'redis-cli', '--raw', 'KEYS', `lock:unit:*:${night}*`],
      { encoding: 'utf8' },
    ).trim();
    for (const k of keysRaw.split(/\r?\n/)) {
      if (k.trim()) lockKeys.push(k.trim());
    }
  }
  if (lockKeys.length > 0) {
    execFileSync('docker', ['exec', 'homestay-redis', 'redis-cli', 'DEL', ...new Set(lockKeys)]);
  }
  for (const p of phones) {
    execFileSync('docker', [
      'exec',
      'homestay-redis',
      'redis-cli',
      'DEL',
      `otp:code:${p}`,
      `otp:ratelimit:${p}`,
      `otp:attempts:${p}`,
    ]);
  }
}

async function main() {
  const health = await apiRequest('/actuator/health');
  if (!health.ok) {
    throw new Error(`Backend not healthy on ${API_TARGET.origin} (${health.status})`);
  }

  const checkIn = formatIstDate(180);
  const checkOut = formatIstDate(182);
  const searchRes = await apiRequest(`/api/v1/properties?checkIn=${checkIn}&checkOut=${checkOut}&adults=2`);
  if (!searchRes.ok) {
    throw new Error(`Property discovery failed (${searchRes.status})`);
  }
  const searchPage = await searchRes.json();
  const targetProp = searchPage.content?.[0];
  if (!targetProp) throw new Error('No published properties returned');

  const detailRes = await apiRequest(`/api/v1/properties/${targetProp.slug}?checkIn=${checkIn}&checkOut=${checkOut}&adults=2`);
  const detail = await detailRes.json();
  const roomUnit = detail.units.find((u) => u.unitType === 'ROOM' && u.active) || detail.units[0];
  if (!roomUnit) throw new Error('No active room unit found');

  // Warmup search & quote paths so JVM C2 JIT and connection pools settle before timing
  for (let i = 0; i < 20; i += 1) {
    await apiRequest(`/api/v1/properties?checkIn=${checkIn}&checkOut=${checkOut}&adults=2`);
    await apiRequest('/api/v1/bookings/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: roomUnit.id,
        checkIn,
        checkOut,
        adults: 2,
        children: 0,
        guestState: 'Uttarakhand',
      }),
    });
  }

  // 1. Sustained Concurrent Search Benchmark (250 requests @ 10 concurrency)
  const searchStarted = performance.now();
  const searchLatencies = await runPool(250, 10, async () => {
    const t0 = performance.now();
    const res = await apiRequest(`/api/v1/properties?checkIn=${checkIn}&checkOut=${checkOut}&adults=2`);
    if (res.status !== 200) {
      throw new Error(`Search benchmark non-200 status: ${res.status}`);
    }
    await res.arrayBuffer();
    return performance.now() - t0;
  });
  const searchElapsedSec = (performance.now() - searchStarted) / 1000;
  searchLatencies.sort((a, b) => a - b);

  // 2. Sustained Concurrent Quote Benchmark (250 requests @ 10 concurrency)
  const quoteStarted = performance.now();
  const quoteLatencies = await runPool(250, 10, async () => {
    const t0 = performance.now();
    const res = await apiRequest('/api/v1/bookings/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: roomUnit.id,
        checkIn,
        checkOut,
        adults: 2,
        children: 0,
        guestState: 'Uttarakhand',
      }),
    });
    if (res.status !== 200) {
      throw new Error(`Quote benchmark non-200 status: ${res.status}`);
    }
    await res.arrayBuffer();
    return performance.now() - t0;
  });
  const quoteElapsedSec = (performance.now() - quoteStarted) / 1000;
  quoteLatencies.sort((a, b) => a - b);

  // 3. Live 20-Way Concurrent Contention Burst (/api/v1/bookings/hold)
  const phonesLocal = Array.from({ length: 20 }, (_, i) => `96099${String(i).padStart(5, '0')}`);
  const phonesE164 = phonesLocal.map((p) => `+91${p}`);
  cleanupStressUsersAndHolds(phonesE164, checkIn, checkOut);

  let holdStatuses = [];
  let holdLatencies = [];
  try {
    const tokens = [];
    for (const phone of phonesLocal) {
      tokens.push(await otpLoginAsStressGuest(phone));
    }
    const results = await Promise.all(
      tokens.map(async (token, idx) => {
        const t0 = performance.now();
        const res = await apiRequest('/api/v1/bookings/hold', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'Idempotency-Key': `stress-hold-${Date.now()}-${idx}`,
          },
          body: JSON.stringify({
            unitId: roomUnit.id,
            checkIn,
            checkOut,
            adults: 2,
            children: 0,
            pets: 0,
            guestState: 'Uttarakhand',
          }),
        });
        const latency = performance.now() - t0;
        await res.arrayBuffer();
        return { status: res.status, latency };
      }),
    );
    holdStatuses = results.map((r) => r.status);
    holdLatencies = results.map((r) => r.latency).sort((a, b) => a - b);
  } finally {
    cleanupStressUsersAndHolds(phonesE164, checkIn, checkOut);
  }

  const created = holdStatuses.filter((s) => s === 201).length;
  const conflicts = holdStatuses.filter((s) => s === 409).length;
  const unexpected = holdStatuses.filter((s) => s !== 201 && s !== 409).length;

  const summary = {
    search_250_at_10: {
      rps: Number((250 / searchElapsedSec).toFixed(1)),
      p50Ms: percentile(searchLatencies, 50),
      p95Ms: percentile(searchLatencies, 95),
      p99Ms: percentile(searchLatencies, 99),
      maxMs: percentile(searchLatencies, 100),
      errors: 0,
    },
    quote_250_at_10: {
      rps: Number((250 / quoteElapsedSec).toFixed(1)),
      p50Ms: percentile(quoteLatencies, 50),
      p95Ms: percentile(quoteLatencies, 95),
      p99Ms: percentile(quoteLatencies, 99),
      maxMs: percentile(quoteLatencies, 100),
      errors: 0,
    },
    hold_20way_burst: {
      created,
      conflicts,
      unexpected,
      p95Ms: percentile(holdLatencies, 95),
      maxMs: percentile(holdLatencies, 100),
    },
  };

  console.log(JSON.stringify(summary, null, 2));

  if (summary.search_250_at_10.p95Ms > 300 || summary.quote_250_at_10.p95Ms > 300) {
    throw new Error(`P95 latency SLA exceeded: ${JSON.stringify(summary)}`);
  }
  if (created !== 1 || conflicts !== 19 || unexpected !== 0) {
    throw new Error(`20-way contention burst assertion failed: ${JSON.stringify(holdStatuses)}`);
  }
}

await main();
