import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // Verify PNG signature
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${filePath} must be a valid PNG`);
  // IHDR width and height are big-endian uint32 at bytes 16..24
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

test('CareFlow PWA icon assets exist with exact required dimensions and zero text in SVG', () => {
  const svgPath = path.join(ROOT, 'public/icon.svg');
  assert.ok(fs.existsSync(svgPath), 'public/icon.svg must exist');
  const svgContent = fs.readFileSync(svgPath, 'utf8');
  assert.ok(!/<text[\s>]/i.test(svgContent), 'CareFlow SVG icon must not contain text elements');

  const expectedPngs: [string, number, number][] = [
    ['public/pwa-192x192.png', 192, 192],
    ['public/pwa-512x512.png', 512, 512],
    ['public/pwa-maskable-512x512.png', 512, 512],
    ['public/apple-touch-icon.png', 180, 180],
  ];

  for (const [rel, w, h] of expectedPngs) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `${rel} must exist`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, w, `${rel} width must be ${w}`);
    assert.equal(dims.height, h, `${rel} height must be ${h}`);
  }
});

test('index.html includes PWA mobile meta tags, CareFlow icons, and splash markup', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /name="theme-color" content="#0F766E"/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="CareFlow"/);
  assert.match(html, /rel="apple-touch-icon"[^>]*href="\/apple-touch-icon\.png"/);
  assert.match(html, /href="\/pwa-192x192\.png"/);
  assert.match(html, /href="\/icon\.svg"/);
});

test('vite.config.ts configures valid standalone CareFlow manifest and NetworkOnly Firebase endpoints', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(cfg, /VitePWA\(/);
  assert.match(cfg, /id:\s*'\/'/);
  assert.match(cfg, /name:\s*'CareFlow'/);
  assert.match(cfg, /short_name:\s*'CareFlow'/);
  assert.match(cfg, /start_url:\s*'\/'/);
  assert.match(cfg, /display:\s*'standalone'/);
  assert.match(cfg, /pwa-192x192\.png/);
  assert.match(cfg, /pwa-512x512\.png/);
  assert.match(cfg, /pwa-maskable-512x512\.png/);
  assert.match(cfg, /purpose:\s*'maskable'/);
  assert.match(cfg, /firestore\|identitytoolkit\|securetoken/);
  assert.match(cfg, /handler:\s*'NetworkOnly'/);
});

test('src/main.tsx registers the PWA service worker via virtual:pwa-register', () => {
  const mainTsx = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf8');
  assert.match(mainTsx, /virtual:pwa-register/);
  assert.match(mainTsx, /registerSW\(/);
});

test('Firestore security rules remain owner-restricted and unweakened', () => {
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(rules, /bro\.for\.gaming123@gmail\.com/);
  assert.match(rules, /request\.auth != null/);
  assert.match(rules, /allow read, write: if false;/);
});
