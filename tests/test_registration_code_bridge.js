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
      const item = messages[0];
      listener({ origin: item.origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: item.message.requestId, ok: true, result } });
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('cliente real transmite mfRequestRegistrationCode sem falsear a ponte', async () => {
  const bridge = bridgeFixture();
  const client = clientApi.createClient({
    enabled: true,
    bridgeUrl: 'https://bridge.test/exec',
    bridgeOrigin: 'https://bridge.test',
    frontId: 'vida',
    window: bridge.hostWindow,
    document: bridge.document,
  });

  const resultPromise = client.requestRegistrationCode('  Pessoa@Example.COM  ');
  await tick();
  assert.equal(bridge.messages.length, 1);
  const request = bridge.messages[0];
  assert.equal(request.origin, 'https://bridge.test');
  assert.equal(request.message.channel, 'euplus-course-v1');
  assert.equal(request.message.type, 'request');
  assert.equal(request.message.action, 'mfRequestRegistrationCode');
  assert.deepEqual(request.message.payload, { email: 'pessoa@example.com' });
  bridge.respond({ sent: true });
  assert.deepEqual(await resultPromise, { sent: true });
  client.dispose();
});
