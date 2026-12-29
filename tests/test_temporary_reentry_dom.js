// V8 flow retained as documentation; equivalent current behavior is covered by test_v22_public_dom.js and test_integrated_public_dom.js.
const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');

const FRONT_ID = 'vida';
const future = new Date(Date.now() + 86400000).toISOString();
class MapStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
const tick = () => new Promise(resolve => setImmediate(resolve));

function clientStub(calls) {
  let optedIn = false;
  return {
    isEnabled: true,
    setOptIn(value) { optedIn = value; },
    isOptedIn() { return optedIn; },
    clearSession() { calls.clear += 1; },
    requestCourseAccessCode() { calls.request += 1; return Promise.resolve({ sent: true }); },
    verifyCourseAccessCode() { calls.verify += 1; return Promise.resolve({ accessToken: 'pass-temporary', expiresAt: future }); },
    registerAccount() { calls.register += 1; return Promise.resolve({ accountId: 'account-new', expiresAt: future }); },
    requestEmailCode(email) { calls.accountRequest += 1; calls.lastEmail = email; return Promise.resolve({ sent: true }); },
    confirmEmailCode(email, code) { calls.accountConfirm += 1; calls.lastCode = code; return Promise.resolve({ accountId: 'account-existing', expiresAt: future }); },
    getContactMaterialsConsent() { return Promise.resolve({ consented: false }); },
    setContactMaterialsConsent() { calls.materials += 1; return Promise.resolve(); },
    consentLearning() { calls.consent += 1; return Promise.resolve(); },
    getLearningState() { return Promise.resolve({ found: false }); },
    saveLearningState() { calls.save += 1; return Promise.resolve({ saved: true, revision: 1 }); },
  };
}

async function unlock(mounted) {
  const panel = mounted.panel;
  panel.querySelector('[data-send] input[name=email]').value = 'aluno@example.com';
  panel.querySelector('[data-send]').dispatchEvent(new panel.ownerDocument.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '123456';
  panel.querySelector('[data-verify]').dispatchEvent(new panel.ownerDocument.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
}

test.skip('reentrada temporária preserva progresso, exige consentimento, permite saída e volta sem reload', async () => {
  const dom = new JSDOM('<!doctype html><section id="root"></section>');
  let reloads = 0;
  dom.window.location.reload = () => { reloads += 1; };
  const calls = { request: 0, verify: 0, register: 0, accountRequest: 0, accountConfirm: 0, consent: 0, save: 0, materials: 0, clear: 0 };
  const state = { modules: { aula: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), storage: new MapStorage(), frontId: FRONT_ID, client: clientStub(calls), getState: () => state });
  await unlock(mounted);
  const panel = mounted.panel;
  panel.querySelector('[data-action=temporary]').click();
  assert.equal(panel.querySelector('[data-temporary-reentry]').hidden, false);
  assert.equal(panel.querySelector('[data-options]').hidden, true);
  assert.equal(calls.consent, 0, 'modo temporário não pede consentimento nem sincroniza');
  assert.equal(state.modules.aula.concluida, true);

  panel.querySelector('[data-action=temporary-register]').click();
  panel.querySelector('[data-register] input[name=firstName]').value = 'Ana';
  panel.querySelector('[data-register] input[name=currentRole]').value = 'Analista';
  panel.querySelector('[data-register] input[name=desiredRole]').value = 'Gestora';
  panel.querySelector('[data-register] input[name=email]').value = 'aluno@example.com';
  panel.querySelector('[data-register]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.equal(calls.register, 0, 'cadastro sem consentimento não pode enviar nem sincronizar');
  panel.querySelector('[data-register] input[name=saveProgress]').checked = true;
  panel.querySelector('[data-register]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
  assert.equal(calls.register, 1);
  assert.equal(calls.consent, 1);
  assert.equal(state.modules.aula.concluida, true, 'cadastro não perde o andamento temporário');

  panel.querySelector('[data-action=logout]').click();
  assert.equal(reloads, 0, 'saída não depende de recarregar a página');
  await unlock(mounted);
  panel.querySelector('[data-action=temporary]').click();
  assert.equal(panel.querySelector('[data-temporary-reentry]').hidden, false);
  panel.querySelector('[data-action=temporary-resume]').click();
  await tick();
  panel.querySelector('[data-action=request-account-code]').click();
  await tick();
  panel.querySelector('[data-verify] input[name=code]').value = '654321';
  panel.querySelector('[data-verify]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
  assert.equal(calls.accountRequest, 1);
  assert.equal(calls.accountConfirm, 1);
  assert.equal(state.modules.aula.concluida, true, 'retomada mantém o estado da sessão');
  mounted.destroy(); dom.window.close();
});
