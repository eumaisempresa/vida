const assert = require('node:assert/strict');
const test = require('node:test');
const clientApi = require('../integrada/euplus-course-client.js');

function bridgeFixture() {
  const messages = [];
  let listener;
  const response = { length: 0, postMessage() {} };
  const hostWindow = {
    location: { href: 'https://trilhas.eumaisempresa.com.br/vida/' },
    addEventListener(type, fn) { if (type === 'message') listener = fn; },
    removeEventListener() {}
  };
  const document = {
    createElement() { const frame = { contentWindow: { length: 1, frames: [response] }, style: {}, parentNode: null, setAttribute() {} }; response.postMessage = (message, origin) => messages.push({ message, origin }); return frame; },
    body: { appendChild(frame) { frame.parentNode = this; queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } })); }, removeChild() {} },
    documentElement: { appendChild() {} }
  };
  return { messages, hostWindow, document, respond(result, ok = true, error = 'Falha simulada') { const item = messages.shift(); listener({ origin: item.origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: item.message.requestId, ok, result: ok ? result : undefined, error: ok ? undefined : error } }); } };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
function setup() { const b = bridgeFixture(); const client = clientApi.createClient({ enabled: true, bridgeUrl: 'https://bridge.test/exec', bridgeOrigin: 'https://bridge.test', frontId: 'vida', sessionToken: 'session-a', consent: true, window: b.hostWindow, document: b.document }); return { b, client }; }

test('get/start/submite usam sessão, frontId e courseId exatos', async () => {
  const { b, client } = setup();
  const content = client.getFinalAssessment('curso-01'); await tick();
  assert.deepEqual(b.messages[0].message.payload, { sessionToken: 'session-a', frontId: 'vida', courseId: 'curso-01' });
  b.respond({ available: true, mode: 'legacy_written', frontId: 'vida', courseId: 'curso-01', rubric: ['a', 'b', 'c'] }); await content;
  const start = client.startFinalAssessment('curso-01'); await tick();
  assert.equal(b.messages[0].message.action, 'mfStartFinalAssessment');
  assert.deepEqual(b.messages[0].message.payload, { sessionToken: 'session-a', frontId: 'vida', courseId: 'curso-01' });
  b.respond({ started: true, attemptToken: 'a'.repeat(64), mode: 'legacy_written' }); await start;
  const submit = client.submitFinalAssessment('a'.repeat(64), { text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricScores: [true, false, true] }, 'curso-01'); await tick();
  assert.equal(b.messages[0].message.action, 'mfSubmitFinalAssessment');
  assert.deepEqual(b.messages[0].message.payload, { sessionToken: 'session-a', frontId: 'vida', courseId: 'curso-01', attemptToken: 'a'.repeat(64), text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricScores: [true, false, true] });
  b.respond({ submitted: true, score: 66.67, passed: false, status: 'server_side' }); await submit;
  client.dispose();
});

test('sem sessão não há RPC e payload rejeita campos de rubrica incompatíveis', async () => {
  const { client, b } = setup(); client.clearSession();
  await assert.rejects(client.getFinalAssessment('curso-01'), /Sessão autenticada/);
  assert.equal(b.messages.length, 0);
  await assert.rejects(client.submitFinalAssessment('a'.repeat(64), { text: 'x'.repeat(150), justification: 'y'.repeat(80), rubricSelections: [true, true, true] }, 'curso-01'), /rubricScores ou answerOptionIndexes/);
  client.dispose();
});

test('respostas ambíguas e falhas da ponte rejeitam sem repetir automaticamente', async () => {
  const { client, b } = setup();
  const request = client.getFinalAssessment('curso-01'); await tick(); b.respond({ available: true, mode: 'unexpected', frontId: 'vida', courseId: 'curso-01' }); await request;
  const second = client.getFinalAssessment('curso-01'); await tick(); assert.equal(b.messages.length, 1); b.respond(null, false, 'expirada'); await assert.rejects(second, /expirada/); client.dispose();
});
