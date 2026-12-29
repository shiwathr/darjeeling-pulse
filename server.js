const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8'
};

const BLOCKED_FILES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'firestore.rules',
  'firebase-blueprint.json',
  'firebase.json',
  '.firebaserc',
  '.gcloudignore',
  '.gitignore',
  'README.md',
  'SECURITY_AUDIT.md',
  'PRIVACY_REVIEW.md',
  'PRODUCTION_READINESS.md',
  'TESTING.md'
]);

const BLOCKED_PREFIXES = ['/tests/', '/.github/', '/.git/'];

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()'
};

function sendStaticFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const isCodeAsset = ['.html', '.css', '.js', '.mjs', '.json'].includes(ext);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    'Cache-Control': isCodeAsset ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal server error');
  });
  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  let rawUrl = '/';
  try {
    rawUrl = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  if (rawUrl.includes('\0')) {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  if (rawUrl.split(/[\\/]+/).includes('..')) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let safePath = path.normalize(rawUrl);
  if (safePath === '/' || safePath === '\\') safePath = '/index.html';
  if (!safePath.startsWith('/')) safePath = `/${safePath}`;

  const lowerPath = safePath.toLowerCase();
  const baseName = path.basename(safePath);
  if (
    baseName.startsWith('.') ||
    BLOCKED_FILES.has(baseName) ||
    BLOCKED_PREFIXES.some((prefix) => lowerPath.startsWith(prefix))
  ) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const rootResolved = path.resolve(ROOT);
  const filePath = path.resolve(rootResolved, `.${safePath}`);
  if (filePath !== rootResolved && !filePath.startsWith(rootResolved + path.sep)) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isFile()) {
      sendStaticFile(req, res, filePath);
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    // Missing asset files should return 404, not index.html with 200
    if (ext && ext !== '.html') {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    sendStaticFile(req, res, path.join(rootResolved, 'index.html'));
  });
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Darjeeling Pulse running on port ${PORT}`);
  });
}

module.exports = { server, SECURITY_HEADERS, BLOCKED_FILES };
