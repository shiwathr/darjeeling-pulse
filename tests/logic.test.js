const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const { server, SECURITY_HEADERS, BLOCKED_FILES } = require('../server.js');

const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const syncJs = fs.readFileSync(path.join(ROOT, 'firebase-sync.js'), 'utf8');
const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

function httpGet(port, reqPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('Traffic status model includes UNKNOWN and never defaults empty nodes to Clear', () => {
  assert.match(appJs, /unknown:\s*\{\s*label:\s*'No report'/);
  assert.match(appJs, /let est = 'unknown';/);
  assert.match(appJs, /let source = 'No recent report';/);
  assert.match(appJs, /No recent reports/);
});

test('Privacy: GPS rounding, first-name-only display, no email/UID leaks in errors or cache', () => {
  assert.match(syncJs, /function roundApproxCoord\(val\)/);
  assert.match(syncJs, /Math\.round\(val \* 1000\) \/ 1000/);
  assert.match(syncJs, /function safeDisplayName\(user/);
  assert.doesNotMatch(syncJs, /providerInfo:/);
  assert.doesNotMatch(syncJs, /email:\s*u\?\.email/);
  assert.match(appJs, /function stripPrivateFields\(item\)/);
  assert.doesNotMatch(appJs, /Signed in as \$\{u\.displayName \|\| u\.email\}/);
});

test('Duplicate report prevention and atomic confirmation batch exist', () => {
  assert.match(appJs, /let isSubmittingReport = false;/);
  assert.match(appJs, /let isSubmittingTrip = false;/);
  assert.match(appJs, /CONFIRMED_STORAGE_KEY/);
  assert.match(syncJs, /writeBatch\(db\)/);
  assert.match(syncJs, /confirmations', user\.uid/);
});

test('Expiry / 5-day TTL logic enforced in both rules and client', () => {
  assert.match(rulesText, /isValidTtlExpiry\(request\.resource\.data\.expiresAt\)/);
  assert.match(appJs, /const TTL_DAYS_MS = 5 \* 24 \* 60 \* 60 \* 1000;/);
  assert.match(appJs, /function isFreshWithin5Days\(item\)/);
  assert.match(syncJs, /expiresAt:\s*Timestamp\.fromMillis\(now \+ TTL_DAYS_MS\)/);
});

test('Firestore rules enforce admin junctions, atomic votes, and author/admin resolve & delete', () => {
  assert.match(rulesText, /function isAdmin\(\)/);
  assert.match(rulesText, /match \/confirmations\/\{uid\}/);
  assert.match(rulesText, /allow list:\s*if false;/);
  assert.match(rulesText, /existsAfter\(/);
  assert.match(rulesText, /!exists\(/);
  assert.match(rulesText, /match \/admin\/\{document=\*\*\}/);
  assert.match(rulesText, /match \/config\/\{document=\*\*\}/);
  assert.match(rulesText, /allow read, write:\s*if false;/);
});

test('PWA manifest is valid and aligned with dark theme', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#0d171b');
  assert.equal(manifest.theme_color, '#0d171b');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
});

test('Static server sets security headers, blocks sensitive files, and returns 404 for missing assets', async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const home = await httpGet(port, '/');
    assert.equal(home.status, 200);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      assert.equal(home.headers[k.toLowerCase()], v);
    }

    for (const f of ['firestore.rules', 'server.js', 'package.json', 'SECURITY_AUDIT.md', '.firebaserc']) {
      assert.ok(BLOCKED_FILES.has(f), `${f} should be in BLOCKED_FILES`);
      const res = await httpGet(port, `/${f}`);
      assert.equal(res.status, 404, `${f} must not be served`);
    }

    const traversal = await httpGet(port, '/..%2f..%2fetc%2fpasswd');
    assert.ok(traversal.status === 403 || traversal.status === 404);

    const missingAsset = await httpGet(port, '/does-not-exist.js');
    assert.equal(missingAsset.status, 404);

    const methodNotAllowed = await httpGet(port, '/', 'POST');
    assert.equal(methodNotAllowed.status, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('No obvious hardcoded secrets or private keys in repository', () => {
  const checked = ['app.js', 'firebase-sync.js', 'server.js', 'sw.js', 'index.html', 'about.html'];
  for (const file of checked) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(content, /BEGIN (RSA |EC )?PRIVATE KEY/);
    assert.doesNotMatch(content, /FIREBASE_TOKEN\s*=/);
  }
});

test('Building listings: data is complete and sourced, and private phones stay hidden', () => {
  const b = require('../buildings.js');
  const { listings } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/buildings.json'), 'utf8'));
  for (const l of listings) {
    assert.ok(l.title && l.area, 'title and area are required');
    assert.ok(b.TYPES.includes(l.type), `${l.title}: unknown type`);
    assert.ok(b.safeUrl(l.sourceUrl), `${l.title}: sourceUrl is required`);
    if (l.photoUrl) assert.match(l.photoUrl, /^https:\/\//, `${l.title}: photo must use https`);
    assert.match(l.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
    // The JSON file is public, so a private number must not be in it at all
    if (l.phone) assert.ok(b.publicPhone(l), `${l.title}: phone needs a valid number and phoneBasis`);
  }
  assert.equal(b.publicPhone({ phone: '90000 00000' }), null);
  assert.equal(b.publicPhone({ phone: '090000 00000', phoneBasis: 'business' }), '+919000000000');
  assert.equal(b.safeUrl('javascript:alert(1)'), null);
  assert.equal(b.formatPrice(12500000), '₹1.25 crore');
  assert.equal(b.formatPrice(null), 'Price on request');
  assert.equal(b.isStale('2026-01-01', Date.parse('2026-01-20')), false);
  assert.equal(b.isStale('2026-01-01', Date.parse('2026-03-01')), true);
  const rows = [{ title: 'A', area: 'Ghoom', type: 'house', priceInr: 9e6 }, { title: 'B', area: 'Mirik', type: 'flat' }];
  assert.deepEqual(b.filterListings(rows, { maxPrice: 1e7 }).map((r) => r.title), ['A']);
});
