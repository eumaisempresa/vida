const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const VERSION = '20261231-sync-assessment-2';
const CSS_VERSION = '20270101-mobile-focus-1';
const ADAPTER_VERSION = '20270101-p0-session-consent-1';
const CLIENT_VERSION = '20261231-private-revocation-1';
const UI_VERSION = '20270101-p0-session-consent-1';
const CERTIFICATE_VERSION = '20270101-p0-assessment-consent-1';
const FOCUS_VERSION = '20270101-mobile-focus-1';
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const expectedResources = [
  'styles.css',
  'integrada/euplus-course-client.js',
  'integrada/euplus-sync-ui.js',
  'integrada/euplus-legacy-recovery.js',
  'euplus-sync-adapter.js'
];

test('app.js usa a nova versão; a configuração da ponte mantém o cache-buster da emissão de certificado', () => {
  assert.match(INDEX, new RegExp(`src="app\\.js\\?v=${FOCUS_VERSION}"`));
  assert.match(INDEX, new RegExp(`src="euplus-mf-config\\.js\\?v=${CERTIFICATE_VERSION}"`));
  assert.doesNotMatch(INDEX, /src="app\.js\?v=(?!20270101-mobile-focus-1)[^" ]+"/);
  assert.doesNotMatch(INDEX, /src="euplus-mf-config\.js\?v=(?!20270101-p0-assessment-consent-1)[^" ]+"/);
});

test('página principal referencia recursos alterados com a versão de sincronização atual', () => {
  for (const resource of expectedResources) {
    if (resource === 'integrada/euplus-course-client.js' || resource === 'integrada/euplus-sync-ui.js' || resource === 'euplus-sync-adapter.js') continue;
    const escaped = resource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const version = resource === 'styles.css' ? CSS_VERSION : VERSION;
    const pattern = new RegExp(`(?:src|href)="${escaped}\\?v=${version}"`);
    assert.match(INDEX, pattern, `${resource} precisa da versão ${version}`);
  }
});

test('página principal não mantém versões antigas nos recursos alterados', () => {
  for (const resource of expectedResources) {
    if (resource === 'integrada/euplus-course-client.js' || resource === 'integrada/euplus-sync-ui.js' || resource === 'euplus-sync-adapter.js') continue;
    const escaped = resource.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const version = resource === 'styles.css' ? CSS_VERSION : VERSION;
    const pattern = new RegExp(`(?:src|href)="${escaped}\\?v=(?!${version})[^" ]+"`);
    assert.doesNotMatch(INDEX, pattern, `${resource} ainda aponta para uma versão antiga`);
  }
});

test('adapter de revogação usa cache-buster próprio', () => {
  assert.match(INDEX, new RegExp(`src="euplus-sync-adapter\\.js\\?v=${ADAPTER_VERSION}"`));
});
test('cliente real de cadastro usa cache-buster próprio da ponte de código', () => {
  assert.match(INDEX, new RegExp(`src="integrada/euplus-course-client\\.js\\?v=${CLIENT_VERSION}"`));
  assert.doesNotMatch(INDEX, /src="integrada\/euplus-course-client\.js\?v=(?!20261231-private-revocation-1)[^" ]+"/);
});

test('UI de ativação usa cache-buster próprio da correção de sessão', () => {
  assert.match(INDEX, new RegExp(`src="integrada/euplus-sync-ui\\.js\\?v=${UI_VERSION}"`));
  assert.doesNotMatch(INDEX, /src="integrada\/euplus-sync-ui\.js\?v=(?!20270101-p0-session-consent-1)[^" ]+"/);
});

test('progress.js permanece sem cache-buster até ser alterado', () => {
  assert.match(INDEX, /<script src="progress\.js" defer><\/script>/);
});
