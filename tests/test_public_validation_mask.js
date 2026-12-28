const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const NEW_SERIAL = 'EU-' + 'A'.repeat(24);
const LEGACY_SERIAL = 'EU-TESTE-' + 'B'.repeat(32);
const LEGACY_ADDITIONAL_SERIAL = 'LEGACY-2026-ABC';

function load(response, serial = NEW_SERIAL) {
  const calls = [];
  const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'validar-certificado.html'), 'utf8'), { url: 'https://trilhas.example/validar-certificado.html', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.EUPlusMF_BRIDGE_URL = 'https://bridge.example/exec';
  dom.window.EUPlusMF_BRIDGE_ORIGIN = 'https://bridge.example';
  dom.window.EUPlusCourseClient = { createTransport: () => ({ enabled: true, request: async (method, payload) => { calls.push({ method, payload }); return typeof response === 'function' ? response(method, payload) : response; } }) };
  dom.window.eval(fs.readFileSync(path.join(ROOT, 'validacao/validar-certificado.js'), 'utf8'));
  dom.window.document.getElementById('serial').value = serial;
  dom.window.document.getElementById('validation-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  return { dom, calls };
}
function valid() { return { valid: true, firstName: 'Sofia', date: '2026-12-22' }; }
function tick() { return new Promise((resolve) => setImmediate(resolve)); }

for (const [name, serial] of [['formato canônico atual', NEW_SERIAL], ['formato legado', LEGACY_SERIAL], ['formato legado adicional', LEGACY_ADDITIONAL_SERIAL]]) {
  test(`aceita ${name}, envia o serial solicitado e exibe somente o contrato mínimo`, async () => {
    const { dom, calls } = load(valid, serial); await tick();
    try {
      assert.equal(dom.window.document.getElementById('validation-result').hidden, false);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, 'mfValidateCourseCertificate');
      assert.equal(calls[0].payload.serial, serial);
      const text = dom.window.document.getElementById('validation-result').textContent;
      assert.match(text, /Sofia/);
      assert.match(text, /2026-12-22/);
      assert.doesNotMatch(text, /Código|Curso|status|consentimento/);
    } finally { dom.window.close(); }
  });
}

test('aceita o mesmo resultado dentro de wrapper de uma camada', async () => {
  const { dom } = load(() => ({ ok: true, result: valid() })); await tick();
  try { assert.equal(dom.window.document.getElementById('validation-result').hidden, false); } finally { dom.window.close(); }
});

for (const [name, response] of [
  ['firstName ausente', { valid: true, date: '2026-12-22' }],
  ['data ausente', { valid: true, firstName: 'Sofia' }],
  ['nome com marcação', { valid: true, firstName: '<img>', date: '2026-12-22' }],
  ['nome composto', { valid: true, firstName: 'Sofia Maria', date: '2026-12-22' }],
  ['data impossível', { valid: true, firstName: 'Sofia', date: '2026-02-30' }],
  ['valid falso', { valid: false, firstName: 'Sofia', date: '2026-12-22' }],
]) test(`falha fechada para ${name}`, async () => {
  const { dom } = load(response); await tick();
  try { assert.equal(dom.window.document.getElementById('validation-result').hidden, true); assert.equal(dom.window.document.querySelectorAll('img,b').length, 0); } finally { dom.window.close(); }
});

test('não depende de consentimento ou campos extras da resposta', async () => {
  const { dom } = load({ ...valid(), publicConsent: false, publicConsentRevoked: true, verificationCode: 'não exibir', course: 'não exibir', status: 'não exibir' }); await tick();
  try {
    const text = dom.window.document.getElementById('validation-result').textContent;
    assert.match(text, /Sofia/);
    assert.doesNotMatch(text, /não exibir|Código|Curso|status/);
  } finally { dom.window.close(); }
});

test('formato inválido não consulta nem exibe resultado', async () => {
  const { dom, calls } = load(valid, 'EU-INVALIDO'); await tick();
  try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); assert.match(dom.window.document.getElementById('validation-status').textContent, /formato/); } finally { dom.window.close(); }
});

for (const [name, serial] of [['11 caracteres', 'A'.repeat(11)], ['81 caracteres', 'A'.repeat(81)]]) {
  test(`rejeita serial com ${name} antes da consulta`, async () => {
    const { dom, calls } = load(valid, serial); await tick();
    try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); } finally { dom.window.close(); }
  });
}

test('aceita os limites de 12 e 80 caracteres', async () => {
  for (const serial of ['A'.repeat(12), 'A'.repeat(80)]) {
    const { dom, calls } = load(valid, serial); await tick();
    try { assert.equal(calls[0].payload.serial, serial); assert.equal(dom.window.document.getElementById('validation-result').hidden, false); } finally { dom.window.close(); }
  }
});
test('não exibe mensagem de erro do backend', async () => {
  const { dom } = load(() => { throw new Error('Nome Integral Privado: conteúdo não aprovado'); }); await tick();
  try { assert.doesNotMatch(dom.window.document.body.textContent, /Nome Integral Privado|conteúdo não aprovado/); assert.match(dom.window.document.body.textContent, /Não foi possível consultar agora/); } finally { dom.window.close(); }
});
