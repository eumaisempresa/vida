// V8 flow retained as documentation; equivalent current behavior is covered by test_v22_public_dom.js and test_integrated_public_dom.js.
const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const { createClient } = require('../integrada/euplus-course-client.js');

const FRONT_ID = 'vida';
const future = new Date(Date.now() + 86400000).toISOString();
const past = new Date(Date.now() - 86400000).toISOString();
function clientStub(overrides = {}) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn: (value) => { optedIn = value; },
    isOptedIn: () => optedIn,
    clearSession: () => { clientStub.cleared += 1; },
    validateCourseAccess: overrides.validateCourseAccess || (() => Promise.resolve({ valid: true, expiresAt: future })),
    requestCourseAccessCode: () => Promise.resolve({ sent: true }),
    verifyCourseAccessCode: () => Promise.resolve({ accessToken: 'token-a', expiresAt: future }),
    requestEmailCode: () => Promise.resolve({ sent: true }),
    confirmEmailCode: () => Promise.resolve({ accountId: 'account-a', expiresAt: future }),
    getContactMaterialsConsent: () => Promise.resolve({ consented: false }),
    consentLearning: () => Promise.resolve(),
    getLearningState: () => Promise.resolve({ found: false }),
    saveLearningState: () => Promise.resolve({ saved: true, revision: 1 }),
    ...overrides,
  };
}
clientStub.cleared = 0;
function setup(storage, client, syncOptions = {}) {
  const dom = new JSDOM('<!doctype html><p id="save-status">Andamento atualizado nesta sessão; aguardando confirmação da conta.</p><section id="root"></section>', { url: 'http://localhost/' + FRONT_ID + '/' });
  const mounted = ui.mount({ root: dom.window.document.getElementById('root'), storage, frontId: FRONT_ID, client, title: 'EU+', ...syncOptions });
  return { dom, mounted };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function resumeAccountV8(mounted) {
  const panel = mounted.panel;
  const win = panel.ownerDocument.defaultView;
  panel.querySelector('[data-send] input[name=email]').value = 'aluno@example.com';
  panel.querySelector('[data-send]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '123456';
  panel.querySelector('[data-verify]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-action=temporary]').click();
  panel.querySelector('[data-action=temporary-resume]').click();
  await tick();
  panel.querySelector('[data-action=request-account-code]').click();
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '654321';
  panel.querySelector('[data-verify]').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
}

test.skip('logout com cliente real desativa opt-in antes de limpar a sessão sem lançar', () => {
  const client = createClient({ frontId: FRONT_ID, enabled: false });
  const calls = [];
  const setOptIn = client.setOptIn;
  const clearSession = client.clearSession;
  client.setOptIn = (value) => { calls.push('setOptIn:' + value); return setOptIn(value); };
  client.clearSession = () => { calls.push('clearSession'); return clearSession(); };
  client.setOptIn(true);
  client.setSessionToken('session-token', { accountId: 'account-a' });
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  const { dom, mounted } = setup(storage, client);
  assert.doesNotThrow(() => mounted.panel.querySelector('[data-action="logout"]').click());
  assert.deepEqual(calls, ['setOptIn:true', 'setOptIn:false', 'clearSession']);
  assert.equal(client.isOptedIn(), false);
  assert.equal(client.getSessionToken(), '');
  assert.equal(client.getAccountState(), null);
  assert.throws(() => client.getLearningState(), /Opt-in explícito/);
  assert.equal(storage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  mounted.destroy(); dom.window.close();
});

test.skip('logout DOM remove passe, bloqueia, invalida sessão e não permite retomar após reload', async () => {
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  const client = clientStub();
  const { dom, mounted } = setup(storage, client);
  await tick();
  mounted.panel.querySelector('[data-action="resume"]').click();
  await tick();
  mounted.panel.querySelector('[data-action="logout"]').click();
  assert.equal(storage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  assert.equal(clientStub.cleared > 0, true);
  assert.match(mounted.panel.querySelector('[data-status]').textContent, /novo código/);
  mounted.destroy();
  const second = setup(storage, client);
  await tick();
  assert.equal(second.mounted.panel.querySelector('[data-action="resume"]').hidden, true);
  second.mounted.destroy();
  dom.window.close();
  second.dom.window.close();
});

test.skip('expiração inequívoca limpa passe sem chamar validação; falha transitória preserva passe', async () => {
  const expiredStorage = new MapStorage();
  expiredStorage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'expired', expiresAt: past }));
  let expiredCalls = 0;
  const expired = setup(expiredStorage, clientStub({ validateCourseAccess: () => { expiredCalls += 1; return Promise.reject(new Error('rede')); } }));
  await tick();
  assert.equal(expiredCalls, 0);
  assert.equal(expiredStorage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  expired.mounted.destroy(); expired.dom.window.close();

  const networkStorage = new MapStorage();
  networkStorage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'keep', expiresAt: future }));
  const network = setup(networkStorage, clientStub({ validateCourseAccess: () => Promise.reject(new Error('falha de rede')) }));
  await tick();
  assert.notEqual(networkStorage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  assert.match(network.mounted.panel.querySelector('[data-status]').textContent, /Não foi possível validar/);
  network.mounted.destroy(); network.dom.window.close();
});

class MapStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
  get(key) { return this.getItem(key); }
  set(key, value) { this.setItem(key, value); }
}


test.skip('expiração ativa limpa passe enquanto a aba fica aberta e restaura o formulário', async () => {
  const storage = new MapStorage();
  const soon = new Date(Date.now() + 20).toISOString();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'soon', expiresAt: soon }));
  const { dom, mounted } = setup(storage, clientStub({ validateCourseAccess: () => Promise.resolve({ valid: true, expiresAt: soon }) }));
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(storage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  assert.equal(mounted.panel.querySelector('[data-send]').hidden, false);
  assert.equal(mounted.panel.querySelector('[data-options]').hidden, true);
  assert.match(mounted.panel.querySelector('[data-status]').textContent, /expirou/);
  mounted.destroy(); dom.window.close();
});

test.skip('focus revalida deadline após suspensão e resposta atrasada não reativa acesso', async () => {
  const storage = new MapStorage();
  const soon = new Date(Date.now() + 500).toISOString();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'pending', expiresAt: soon }));
  let release;
  const client = clientStub({ validateCourseAccess: () => new Promise((resolve) => { release = resolve; }) });
  const { dom, mounted } = setup(storage, client);
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 550));
  dom.window.dispatchEvent(new dom.window.Event('focus'));
  assert.equal(storage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  release({ valid: true, expiresAt: new Date(Date.now() + 86400000).toISOString() });
  await tick();
  assert.equal(mounted.panel.querySelector('[data-options]').hidden, true);
  assert.equal(mounted.panel.querySelector('[data-send]').hidden, false);
  mounted.destroy(); dom.window.close();
});

test.skip('destroy remove deadline sem alterar passe remanescente', async () => {
  const storage = new MapStorage();
  const later = new Date(Date.now() + 35).toISOString();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'later', expiresAt: later }));
  const { dom, mounted } = setup(storage, clientStub());
  mounted.destroy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.notEqual(storage.get(ui.ACCESS_KEY_PREFIX + FRONT_ID), null);
  dom.window.close();
});


test.skip('callback tardio de consentimento após logout não altera a UI bloqueada', async () => {
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  let releaseConsent;
  const client = clientStub({
    getContactMaterialsConsent: () => new Promise((resolve) => { releaseConsent = resolve; }),
    setContactMaterialsConsent: () => new Promise((resolve) => { releaseConsent = resolve; }),
  });
  const { dom, mounted } = setup(storage, client);
  await tick();
  mounted.panel.querySelector('[data-action="resume"]').click();
  await tick();
  mounted.panel.querySelector('[data-action="save-news"]').click();
  mounted.panel.querySelector('[data-action="logout"]').click();
  releaseConsent({ consented: true });
  await tick();
  assert.match(mounted.panel.querySelector('[data-status]').textContent, /novo código/);
  assert.equal(mounted.panel.querySelector('[data-send]').hidden, false);
  mounted.destroy(); dom.window.close();
});

test.skip('salvamento confirmado pelo servidor atualiza painel e faixa superior', async () => {
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  const { dom, mounted } = setup(storage, clientStub());
  try {
    await resumeAccountV8(mounted);
    assert.equal(mounted.panel.querySelector('[data-account-label]').textContent, 'Conta ativa. Books, respostas e textos serão salvos após a sincronização.');
    assert.equal(dom.window.document.getElementById('save-status').textContent, 'Andamento salvo na conta.');
  } finally {
    mounted.destroy(); dom.window.close();
  }
});

test.skip('estado recuperado da conta atualiza a faixa superior após restauração local', async () => {
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  const remote = { modules: { curso: { '1': { passed: true } } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  let local = {};
  const client = clientStub({ getLearningState: () => Promise.resolve({ found: true, revision: 4, state: remote }) });
  const { dom, mounted } = setup(storage, client, {
    getState: () => local,
    replaceState: (state, isCurrent) => { if (!isCurrent()) return false; local = state; return true; },
  });
  try {
    await resumeAccountV8(mounted);
    assert.deepEqual(local, remote);
    assert.equal(dom.window.document.getElementById('save-status').textContent, 'Andamento recuperado da conta.');
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /sincronizado/);
  } finally {
    mounted.destroy(); dom.window.close();
  }
});

test.skip('falha do servidor mantém a faixa sem confirmação positiva', async () => {
  const storage = new MapStorage();
  storage.set(ui.ACCESS_KEY_PREFIX + FRONT_ID, JSON.stringify({ frontId: FRONT_ID, accessToken: 'token-a', expiresAt: future }));
  const { dom, mounted } = setup(storage, clientStub({ saveLearningState: () => Promise.resolve({ saved: false }) }));
  try {
    await resumeAccountV8(mounted);
    assert.equal(dom.window.document.getElementById('save-status').textContent, 'Andamento atualizado nesta sessão; aguardando confirmação da conta.');
    assert.match(mounted.panel.querySelector('[data-status]').textContent, /sincronização não confirmada/);
  } finally {
    mounted.destroy(); dom.window.close();
  }
});
