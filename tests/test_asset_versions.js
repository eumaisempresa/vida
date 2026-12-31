const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const VERSION = '20261231-sync-assessment-2';
const APP_VERSION = '20261231-proof-controls-3';
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const expectedResources = [
  'styles.css',
  'integrada/euplus-course-client.js',
  'integrada/euplus-sync-ui.js',
  'integrada/euplus-legacy-recovery.js',
  'euplus-sync-adapter.js'
];

test('app.js usa o cache-buster específico da correção de controles de prova', () => {
  assert.match(INDEX, new RegExp(`src="app\\.js\\?v=${APP_VERSION}"`));
  assert.doesNotMatch(INDEX, /src="app\.js\?v=(?!20261231-proof-controls-3)[^" ]+"/);
});

test('página principal referencia recursos alterados com a versão de sincronização atual', () => {
  for (const resource of expectedResources) {
    const escaped = resource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?:src|href)="${escaped}\\?v=${VERSION}"`);
    assert.match(INDEX, pattern, `${resource} precisa da versão ${VERSION}`);
  }
});

test('página principal não mantém versões antigas nos recursos alterados', () => {
  for (const resource of expectedResources) {
    const escaped = resource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?:src|href)="${escaped}\\?v=(?!${VERSION})[^" ]+"`);
    assert.doesNotMatch(INDEX, pattern, `${resource} ainda aponta para uma versão antiga`);
  }
});

test('progress.js permanece sem cache-buster até ser alterado', () => {
  assert.match(INDEX, /<script src="progress\.js" defer><\/script>/);
});
