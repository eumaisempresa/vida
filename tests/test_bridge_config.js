const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
test('a URL da ponte ativa a rota MultiFront do Apps Script', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'euplus-mf-config.js'), 'utf8'), { window });
  const bridge = new URL(window.EUPlusMF_BRIDGE_URL);
  assert.equal(bridge.origin, 'https://script.google.com');
  assert.match(bridge.pathname, /\/exec$/);
  assert.equal(bridge.searchParams.get('bridge'), 'mf');
  assert.equal(window.EUPlusMF_SITE_ORIGIN, 'https://trilhas.eumaisempresa.com.br');
  assert.equal(window.EUPlusMF_CERTIFICATE_ENABLED, false);
});
