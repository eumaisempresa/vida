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
function valid(serial) { return { valid: true, verificationCode: serial, printedName: 'S*** A***', course: 'Curso canônico', date: '2026-12-22', status: 'active' }; }
function tick() { return new Promise((resolve) => setImmediate(resolve)); }

for (const [name, serial] of [['formato canônico atual', NEW_SERIAL], ['formato legado', LEGACY_SERIAL], ['formato legado adicional', LEGACY_ADDITIONAL_SERIAL]]) {
  test(`aceita ${name}, envia o serial idêntico e exige eco na resposta`, async () => {
    const { dom, calls } = load((method, payload) => valid(payload.serial), serial); await tick();
    try {
      assert.equal(dom.window.document.getElementById('validation-result').hidden, false);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].method, 'mfValidateCourseCertificate');
      assert.equal(calls[0].payload.serial, serial);
      assert.match(dom.window.document.getElementById('validation-result').textContent, new RegExp(serial));
    } finally { dom.window.close(); }
  });
}

test('aceita o mesmo resultado dentro de wrapper de uma camada', async () => {
  const { dom } = load((method, payload) => ({ ok: true, result: valid(payload.serial) })); await tick();
  try { assert.equal(dom.window.document.getElementById('validation-result').hidden, false); } finally { dom.window.close(); }
});

for (const [name, response] of [
  ['nome integral não aprovado', valid(NEW_SERIAL), 'Nome Integral Privado'],
  ['nome com prefixo longo seguido de asteriscos não aprovado', valid(NEW_SERIAL), 'NomeInteiro***'],
  ['firstName legado sem printedName', { valid: true, firstName: 'Nome Legado', verificationCode: NEW_SERIAL, course: 'C', date: 'D', status: 'active' }],
  ['XSS no nome', valid(NEW_SERIAL), '<img src=x onerror=alert(1)>'],
  ['resposta sem campos canônicos', { valid: true, printedName: 'S***', verificationCode: NEW_SERIAL }],
  ['verificationCode diferente do solicitado', { ...valid(NEW_SERIAL), verificationCode: 'EU-' + 'C'.repeat(24) }],
]) test(`falha fechada para ${name}`, async () => {
  const candidate = name.includes('nome integral') ? { ...response, printedName: 'Nome Integral Privado' } : name.includes('prefixo') ? { ...response, printedName: 'NomeInteiro***' } : name.includes('XSS') ? { ...response, printedName: '<img src=x onerror=alert(1)>' } : response;
  const { dom } = load(candidate); await tick();
  try { assert.equal(dom.window.document.getElementById('validation-result').hidden, true); assert.equal(dom.window.document.getElementById('validation-result').querySelectorAll('script,img,b').length, 0); } finally { dom.window.close(); }
});

test('formato inválido não consulta nem exibe resultado', async () => {
  const { dom, calls } = load(valid(NEW_SERIAL), 'EU-INVALIDO'); await tick();
  try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); assert.match(dom.window.document.getElementById('validation-status').textContent, /formato/); } finally { dom.window.close(); }
});

const CANONICAL_NAME_CASES = [
  ['uma palavra com uma máscara', '*'], ['uma palavra com cinco máscaras', '*****'], ['uma palavra com limite legado', '*'.repeat(120)], ['acentuado em duas palavras', 'É*** O***'], ['apóstrofo', 'D*** O***'],
  ['hífen', 'A*** B***'], ['duas palavras', 'S*** A***']
];
for (const [name, printedName] of CANONICAL_NAME_CASES) {
  test(`aceita saída canônica mfMaskName_ para ${name}`, async () => {
    const { dom } = load({ ...valid(NEW_SERIAL), printedName }); await tick();
    try { assert.equal(dom.window.document.getElementById('validation-result').hidden, false); assert.match(dom.window.document.getElementById('validation-result').textContent, new RegExp(printedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); } finally { dom.window.close(); }
  });
}
for (const printedName of ['J***', '*'.repeat(121), 'J***  S***', 'J*** S*** T***', ' J***', 'J*** ', 'J***\tS***', 'Nome Completo', 'J** S***']) {
  test(`rejeita máscara não canônica: ${JSON.stringify(printedName)}`, async () => {
    const { dom } = load({ ...valid(NEW_SERIAL), printedName }); await tick();
    try { assert.equal(dom.window.document.getElementById('validation-result').hidden, true); } finally { dom.window.close(); }
  });
}
for (const [name, serial] of [['11 caracteres', 'A'.repeat(11)], ['81 caracteres', 'A'.repeat(81)]]) {
  test(`rejeita serial com ${name} antes da consulta`, async () => {
    const { dom, calls } = load(valid(serial), serial); await tick();
    try { assert.equal(calls.length, 0); assert.equal(dom.window.document.getElementById('validation-result').hidden, true); } finally { dom.window.close(); }
  });
}
test('aceita os limites de 12 e 80 caracteres e mantém o eco exato', async () => {
  for (const serial of ['A'.repeat(12), 'A'.repeat(80)]) {
    const { dom, calls } = load(valid(serial), serial); await tick();
    try { assert.equal(calls[0].payload.serial, serial); assert.equal(dom.window.document.getElementById('validation-result').hidden, false); } finally { dom.window.close(); }
  }
});
test('não exibe mensagem de erro do backend', async () => {
  const { dom } = load(() => { throw new Error('Nome Integral Privado: conteúdo não aprovado'); }); await tick();
  try { assert.doesNotMatch(dom.window.document.body.textContent, /Nome Integral Privado|conteúdo não aprovado/); assert.match(dom.window.document.body.textContent, /Não foi possível consultar agora/); } finally { dom.window.close(); }
});
