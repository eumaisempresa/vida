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
    removeEventListener() {},
  };
  const document = {
    createElement() {
      const frame = { contentWindow: { length: 1, frames: [response] }, style: {}, parentNode: null, setAttribute() {} };
      response.postMessage = (message, origin) => messages.push({ message, origin });
      return frame;
    },
    body: {
      appendChild(frame) {
        frame.parentNode = this;
        queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } }));
      },
      removeChild() {},
    },
    documentElement: { appendChild() {} },
  };
  return {
    messages,
    hostWindow,
    document,
    respond(result) {
      const item = messages.shift();
      listener({ origin: item.origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: item.message.requestId, ok: true, result } });
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('saveCourseProgress envia somente progresso permitido e preserva avaliação local', async () => {
  const bridge = bridgeFixture();
  const client = clientApi.createClient({ enabled: true, bridgeUrl: 'https://bridge.test/exec', bridgeOrigin: 'https://bridge.test', frontId: 'vida', sessionToken: 'session-a', consent: true, window: bridge.hostWindow, document: bridge.document });
  const localProgress = {
    modulos: { '1': { concluido: true, score: 99, extra: 'não enviar' } },
    books: { '2': { concluido: true, text: 'b'.repeat(80), response: 'não duplicar', score: 88 } },
    avaliacoes: { 'mini-prova': { concluida: true, score: 100, answer: 'avaliação local' } },
    booksText: 't'.repeat(80), evidences: 'e'.repeat(80), gestorProfileComplete: true, campoIndevido: true,
  };
  const snapshot = structuredClone(localProgress);
  const saved = client.saveCourseProgress('curso-01', localProgress);
  await tick();
  assert.equal(bridge.messages.length, 1);
  const request = bridge.messages[0].message;
  assert.equal(request.action, 'mfSaveCourseProgress');
  assert.deepEqual(request.payload.progress, {
    modulos: { '1': { concluido: true } },
    books: { '2': { concluido: true, text: 'b'.repeat(80) } },
    booksText: 't'.repeat(80), evidences: 'e'.repeat(80), gestorProfileComplete: true,
  });
  assert.equal(Object.hasOwn(request.payload.progress, 'avaliacoes'), false);
  assert.deepEqual(localProgress, snapshot);
  bridge.respond({ saved: true });
  await saved;
  client.dispose();
});
