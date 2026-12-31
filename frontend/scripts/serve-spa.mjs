import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const appName = process.argv[2];
const port = Number(process.argv[3] || 4001);
if (!appName) {
  console.error('Usage: node scripts/serve-spa.mjs <appName> <port>');
  process.exit(1);
}

const rootDir = path.resolve(process.cwd(), 'dist', appName, 'browser');
const indexFile = path.join(rootDir, 'index.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let reqPath = '/';
  try {
    reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }
  const safePath = path.normalize(path.join(rootDir, reqPath === '/' ? 'index.html' : reqPath));
  const insideRoot = safePath === rootDir || safePath.startsWith(rootDir + path.sep);
  if (!insideRoot) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  const hasFile = fs.existsSync(safePath) && fs.statSync(safePath).isFile();
  if (!hasFile && path.extname(reqPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const target = hasFile ? safePath : indexFile;
  if (!fs.existsSync(target)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
});

server.listen(port, () => {
  console.log(`Serving ${appName} SPA at http://localhost:${port}`);
});
