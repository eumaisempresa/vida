const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const TOKEN = 'a'.repeat(64);
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));
function fetchFixture(url) { const relative = String(url).replace(/^\.\//, ''); const file = path.join(ROOT, relative); return Promise.resolve({ ok: fs.existsSync(file), json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) }); }
async function load() {
  const dom = new JSDOM('<!doctype html><p id="save-status"></p><button id="export-backup" hidden></button><button id="clear-data" hidden></button><main id="app"></main>', { url: 'https://trilhas.example/vida/', runScripts: 'outside-only' });
  dom.window.fetch = fetchFixture; dom.window.scrollTo = () => {}; dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.EUPlusMF_CERTIFICATE_ENABLED = false; dom.window.eval(read('progress.js')); dom.window.eval(read('app.js'));
  for (let i = 0; i < 20; i += 1) await tick();
  dom.window.location.hash = '#certificado/curso-01'; dom.window.dispatchEvent(new dom.window.Event('hashchange')); await tick();
  return dom;
}
test('cliente expõe rota privada sem sessão, valida formato e mantém emissão bloqueada', async () => {
  const client = require('../integrada/euplus-course-client.js').createClient({ frontId: 'vida', enabled: false, consent: false });
  assert.equal(typeof client.revokeCertificateDisplayByToken, 'function');
  assert.equal(client.getSessionToken(), '');
  await assert.rejects(client.revokeCertificateDisplayByToken('not-a-secret'), /inválida/);
  await assert.rejects(client.revokeCertificateDisplayByToken(TOKEN), /Sincronização desabilitada/);
  assert.equal(client.getSessionToken(), '');
});
test('DOM: credencial entregue fica em memória, fora do progresso/exportação e revoga por mock', async () => {
  const dom = await load(); const { window } = dom; let received = '';
  try {
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, displayRevocationToken: TOKEN }), true);
    assert.match(window.document.body.textContent, new RegExp(TOKEN));
    assert.equal(JSON.stringify(window.EUPlusFrontStagingBridge.getLearningState()).includes(TOKEN), false);
    assert.equal(window.location.search, '');
    window.EUPlusCertificateRevocationClient = { revokeByToken: (value) => { received = value; return Promise.resolve({ revoked: true }); } };
    const input = window.document.getElementById('revocation-credential-input'); input.value = TOKEN;
    Array.from(window.document.querySelectorAll('button')).find((button) => button.textContent === 'Revogar exibição pública').click(); await tick();
    assert.equal(received, TOKEN); assert.match(window.document.body.textContent, /Exibição pública revogada/);
    window.EUPlusFrontStagingBridge.clearLearningState();
    assert.doesNotMatch(window.document.body.textContent, new RegExp(TOKEN));
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, displayRevocationToken: TOKEN }), false);
    assert.equal(JSON.stringify(window.EUPlusFrontStagingBridge.getLearningState()).includes(TOKEN), false);
  } finally { dom.window.close(); }
});
test('DOM: troca de conta limpa a credencial anterior e rejeita resposta atrasada', async () => {
  const dom = await load(); const { window } = dom; const tokenA = 'b'.repeat(64); const tokenB = 'c'.repeat(64);
  try {
    window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { frontId: 'vida', mode: 'account', identityKey: 'a@example.com' } }));
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, displayRevocationToken: tokenA, accountIdentity: 'a@example.com' }), true);
    assert.match(window.document.body.textContent, new RegExp(tokenA));
    window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { frontId: 'vida', mode: 'account', identityKey: 'b@example.com' } }));
    assert.doesNotMatch(window.document.body.textContent, new RegExp(tokenA));
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, displayRevocationToken: tokenA, accountIdentity: 'a@example.com' }), false);
    assert.equal(window.EUPlusCertificateDelivery.receiveIssueResult({ issued: true, displayRevocationToken: tokenB, accountIdentity: 'b@example.com' }), true);
    assert.match(window.document.body.textContent, new RegExp(tokenB));
  } finally { dom.window.close(); }
});
test('DOM: flag false mantém painel privado disponível, sem chamar emissão', async () => {
  const dom = await load();
  try { assert.ok(dom.window.document.querySelector('.private-credential-panel')); assert.equal(dom.window.document.querySelector('.certificate-disabled-notice').getAttribute('role'), 'status'); assert.equal(dom.window.document.querySelector('.certificate-wrap > .panel.no-print').hidden, false); } finally { dom.window.close(); }
});
