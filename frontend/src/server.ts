import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { existsSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');
const csrIndexFile = join(browserDistFolder, 'index.csr.html');
const upstreamBase = new URL(process.env['API_UPSTREAM_URL'] || 'http://localhost:8080');

const app = express();
app.disable('x-powered-by');
const angularApp = new AngularNodeAppEngine();

const localHttpImgSrc =
  upstreamBase.protocol === 'http:' &&
  (upstreamBase.hostname === 'localhost' || upstreamBase.hostname === '127.0.0.1')
    ? ` http://localhost:${upstreamBase.port || '8080'} http://127.0.0.1:${upstreamBase.port || '8080'}`
    : '';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https:${localHttpImgSrc}`,
  "font-src 'self' data:",
  `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com${localHttpImgSrc}`,
  "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
].join('; ');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")',
  );
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

app.use(['/api', '/media/properties'], (req, res) => {
  if (/[\r\n]/.test(req.originalUrl)) {
    res.status(400).json({ title: 'Bad Request', status: 400, detail: 'Malformed request path' });
    return;
  }
  const client = upstreamBase.protocol === 'https:' ? https : http;
  const headers: http.OutgoingHttpHeaders = { ...req.headers };
  delete headers['connection'];
  headers['host'] = upstreamBase.host;

  const proxyReq = client.request(
    {
      protocol: upstreamBase.protocol,
      hostname: upstreamBase.hostname,
      port: upstreamBase.port || (upstreamBase.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: req.originalUrl,
      headers,
    },
    (proxyRes) => {
      const responseHeaders = { ...proxyRes.headers };
      delete responseHeaders['x-powered-by'];
      res.writeHead(proxyRes.statusCode ?? 502, responseHeaders);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    console.error('SSR API proxy upstream failure:', err.message);
    if (!res.headersSent) {
      res.status(502).json({
        title: 'Bad Gateway',
        status: 502,
        detail: 'Upstream service temporarily unavailable',
      });
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
});

// Serve client-only portal, checkout, and auth routes directly from index.csr.html
// so SSR never injects modulepreload hints for restricted portal chunks prior to guard evaluation.
app.get(/^\/(owner|ops|admin|checkout|bookings|login|unauthorized)(\/|$)/, (_req, res, next) => {
  if (existsSync(csrIndexFile)) {
    res.sendFile(csrIndexFile);
    return;
  }
  next();
});

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4200;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);
