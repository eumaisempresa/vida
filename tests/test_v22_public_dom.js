const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const clientApi = require('../integrada/euplus-course-client.js');

const empty = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
const tick = () => new Promise((r) => setImmediate(r));
function mock() {
  const calls = []; let state = null; let revision = 0; let token = '';
  return {
    calls, isEnabled: true, setOptIn(v) { calls.push(['setOptIn', v]); }, isOptedIn() { return true; },
    setSessionToken(v) { token = v; calls.push(['setSessionToken', v]); }, clearSession() { token = ''; calls.push(['clearSession']); },
    requestRegistrationCode(email) { calls.push(['mfRequestRegistrationCode', { email }]); return Promise.resolve({ sent: true }); },
    requestEmailCode(email) { calls.push(['mfRequestEmailCode', { email }]); return Promise.resolve({ sent: true }); },
    registerAccount(email, code, profile, save, news) { calls.push(['mfRegisterAccount', email, code, profile, save, news]); return Promise.resolve({ signedIn: true, sessionToken: 's-reg', state: { email, emailVerified: true, saveProgressConsent: save, newsConsent: news }, expiresAt: '2099-01-01T00:00:00Z' }); },
    confirmEmailCode(email, code) { calls.push(['mfConfirmEmailCode', { email, code }]); return Promise.resolve({ signedIn: true, sessionToken: 's-login', state: { email, emailVerified: true, saveProgressConsent: true, newsConsent: false }, expiresAt: '2099-01-01T00:00:00Z' }); },
    getLearningState() { calls.push(['mfGetLearningState', token]); return Promise.resolve(state ? { found: true, revision, state } : { found: false, revision: 0 }); },
    saveLearningState(next, expected) { calls.push(['mfSaveLearningState', expected, next]); state = next; revision = expected + 1; return Promise.resolve({ saved: true, revision }); },
    setConsentPreferences(save, news) { calls.push(['mfSetConsentPreferences', save, news]); return Promise.resolve({ saved: true, saveProgressConsent: save, newsConsent: news }); },
    setCertificateConsent(consent) { calls.push(['mfSetCertificateConsent', consent]); return Promise.resolve({ saved: true, certificateConsent: consent }); },
    setCertificateDisplayConsent(consent) { calls.push(['mfSetCertificateDisplayConsent', consent]); return Promise.resolve({ saved: true, certificateDisplayConsent: consent, revocationTokens: [] }); },
    dispose() {},
  };
}
function mount(client, local) {
  const dom = new JSDOM('<section id="root"></section><p id="save-status"></p>');
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, frontId: 'vida', getState: () => local.value, replaceState: (v, guard) => { if (guard && !guard()) return false; local.value = v; return true; }, clearState: () => { local.value = structuredClone(empty); }, eventTarget: dom.window, debounceMs: 1 });
  return { dom, mounted };
}

test('V22 DOM: cadastro true e false, login/restauração, preferências separadas e logout sem RPC real', async () => {
  const client = mock(); const local = { value: structuredClone(empty) }; const { dom, mounted } = mount(client, local); const p = mounted.panel;
  p.querySelector('[data-action=register]').click();
  p.querySelector('[data-registration] input[name=email]').value = 'Pessoa@Example.com';
  p.querySelector('[data-registration] input[name=email]').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  p.querySelector('[data-action=request-registration]').click(); await tick();
  for (const [name, value] of [['firstName','Pessoa'],['currentRole','Analista'],['desiredRole','Gestora'],['code','123456']]) p.querySelector(`[data-registration] [name=${name}]`).value = value;
  p.querySelector('[data-registration]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick();
  assert.equal(client.calls.some((x) => x[0] === 'mfRegisterAccount' && x[4] === false && x[5] === false), true);
  p.querySelector('[data-action=logout]').click();
  p.querySelector('[data-action=register]').click(); p.querySelector('[data-registration] input[name=email]').value = 'Pessoa@Example.com';
  p.querySelector('[data-registration] input[name=email]').dispatchEvent(new dom.window.Event('input', { bubbles: true })); p.querySelector('[data-action=request-registration]').click(); await tick();
  p.querySelector('[data-registration] input[name=saveProgress]').checked = true; p.querySelector('[data-registration] input[name=news]').checked = false; p.querySelector('[data-registration] input[name=code]').value = '654321';
  p.querySelector('[data-registration]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
  assert.equal(client.calls.some((x) => x[0] === 'mfRegisterAccount' && x[4] === true && x[5] === false), true);
  p.querySelector('[data-action=logout]').click(); p.querySelector('[data-action=login]').click();
  p.querySelector('[data-login] input[name=email]').value = 'Pessoa@Example.com'; p.querySelector('[data-action=request-login]').click(); await tick();
  p.querySelector('[data-login] input[name=code]').value = '111111'; p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
  assert.ok(client.calls.some((x) => x[0] === 'mfGetLearningState'));
  p.querySelector('[data-save]').checked = false; p.querySelector('[data-news]').checked = true; p.querySelector('[data-action=save-consents]').click(); await tick();
  assert.deepEqual(client.calls.at(-1), ['mfSetConsentPreferences', false, true]);
  p.querySelector('[data-action=logout]').click(); assert.equal(p.querySelector('[data-account]').hidden, true);
  mounted.destroy(); dom.window.close();
});

test('V22 payloads e coordinator limitam estado, conflito, autosave e não chamam consent legacy', async () => {
  assert.deepEqual(Object.keys(clientApi.registerAccountPayload('A@b.com','123456',{firstName:'A',currentRole:'R',desiredRole:'D',email:'A@b.com',whatsapp:''},false,false)).sort(), ['code','email','newsConsent','profile','saveProgressConsent']);
  assert.throws(() => clientApi.saveLearningStatePayload('s','vida',{text:'x'.repeat(18001)},0), /18\.000/);
  let local = structuredClone(empty); let legacy = 0; let saves = 0;
  const client = { getLearningState: async () => ({ found: false }), saveLearningState: async () => { saves += 1; return { saved: true, revision: saves }; }, consentLearning: () => { legacy += 1; } };
  const c = ui.createCoordinator({ client, getState: () => local, debounceMs: 1 });
  assert.rejects(c.syncAll(), /autorizad/); c.optIn(); await c.syncAll(); local.books = { c: { '1': 'texto local' } }; await new Promise((r) => setTimeout(r, 5)); await c.flushAutosave(); assert.ok(saves >= 2); assert.equal(legacy, 0); c.close();
});

test('curso permanece aberto sem client e sem pré-requisito de Book ou quiz', () => {
  const dom = new JSDOM('<section id="root"></section>'); const local = { value: structuredClone(empty) };
  const m = ui.mount({ root: dom.window.document.querySelector('#root'), client: { isEnabled: false }, getState: () => local.value });
  assert.match(m.panel.textContent, /Estude livremente/); assert.equal(m.panel.querySelector('[data-action=register]').hidden, false); m.destroy(); dom.window.close();
});


test('cadastro não autoaceita; controles autenticados enviam escolhas explícitas e revertem falha', async () => {
  const calls = []; let failDisplay = true;
  const client = mock();
  client.setCertificateConsent = (consent) => { calls.push(['mfSetCertificateConsent', consent]); return Promise.resolve({ saved: true, certificateConsent: consent }); };
  client.setCertificateDisplayConsent = (consent) => {
    calls.push(['mfSetCertificateDisplayConsent', consent]);
    if (failDisplay) return Promise.reject(new Error('falha display'));
    return Promise.resolve({ saved: true, certificateDisplayConsent: consent, revocationTokens: [] });
  };
  const local = { value: structuredClone(empty) }; const { dom, mounted } = mount(client, local); const p = mounted.panel;
  p.querySelector('[data-action=register]').click();
  const form = p.querySelector('[data-registration]');
  assert.equal(form.querySelector('[name=saveProgress]').checked, false);
  assert.equal(form.querySelector('[name=certificateIssueConsent]').checked, false);
  assert.equal(form.querySelector('[name=certificateDisplayConsent]').checked, false);
  assert.equal(form.querySelector('[name=news]').checked, false);
  form.elements.email.value = 'pessoa@example.com'; form.elements.email.dispatchEvent(new dom.window.Event('input', { bubbles: true })); form.querySelector('[data-action=request-registration]').click(); await tick();
  for (const [name, value] of [['firstName','Pessoa'],['currentRole','Analista'],['desiredRole','Gestora'],['code','123456']]) form.elements[name].value = value;
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick();
  assert.deepEqual(calls, []);
  const issue = p.querySelector('[data-certificate-issue]'); const display = p.querySelector('[data-certificate-display]');
  issue.click(); await tick(); assert.deepEqual(calls, [['mfSetCertificateConsent', true]]);
  display.click(); await tick();
  assert.deepEqual(calls, [['mfSetCertificateConsent', true], ['mfSetCertificateDisplayConsent', true]]);
  assert.equal(display.checked, false);
  failDisplay = false; display.click(); await tick();
  assert.deepEqual(calls, [['mfSetCertificateConsent', true], ['mfSetCertificateDisplayConsent', true], ['mfSetCertificateDisplayConsent', true]]);
  assert.equal(display.checked, true);
  issue.click(); await tick();
  assert.deepEqual(calls.at(-1), ['mfSetCertificateConsent', false]);
  assert.equal(issue.checked, false);
  mounted.destroy(); dom.window.close();
});

test('login mostra os dois controles com o estado remoto e não faz RPC de consentimento automático', async () => {
  const client = mock(); const calls = client.calls;
  client.confirmEmailCode = async (email, code) => ({ signedIn: true, sessionToken: 'login-existing', state: {
    email, emailVerified: true, saveProgressConsent: false, newsConsent: false,
    certificateConsent: true, certificateIssueConsent: true, certificateDisplayConsent: true,
  } });
  const local = { value: structuredClone(empty) }; const { dom, mounted } = mount(client, local); const p = mounted.panel;
  p.querySelector('[data-action=login]').click();
  p.querySelector('[data-login] input[name=email]').value = 'existente@example.com';
  p.querySelector('[data-action=request-login]').click(); await tick();
  p.querySelector('[data-login] input[name=code]').value = '111111';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick();
  const issue = p.querySelector('[data-certificate-issue]'); const display = p.querySelector('[data-certificate-display]');
  assert.equal(p.querySelector('[data-certificate-consents]').hidden, false);
  assert.equal(issue.checked, true); assert.equal(display.checked, true);
  assert.equal(calls.some((call) => call[0].includes('Certificate')), false);
  issue.click(); display.click(); await tick();
  assert.deepEqual(calls.filter((call) => call[0].includes('Certificate')), [
    ['mfSetCertificateConsent', false], ['mfSetCertificateDisplayConsent', false],
  ]);
  mounted.destroy(); dom.window.close();
});

test('consentimento de salvamento emite estado confirmado para opt-in e opt-out, mas não para falha', async () => {
  const client = mock();
  const local = { value: structuredClone(empty) };
  const { dom, mounted } = mount(client, local);
  const events = [];
  dom.window.addEventListener('euplus:account-consent-changed', (event) => events.push(event.detail));
  const p = mounted.panel;
  p.querySelector('[data-action=login]').click();
  p.querySelector('[data-login] input[name=email]').value = 'pessoa@example.com';
  p.querySelector('[data-login] input[name=code]').value = '111111';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  p.querySelector('[data-save]').checked = true;
  p.querySelector('[data-action=save-consents]').click();
  await tick();
  assert.equal(events.at(-1).saveProgressConsent, true);
  p.querySelector('[data-save]').checked = false;
  p.querySelector('[data-action=save-consents]').click();
  await tick();
  assert.equal(events.at(-1).saveProgressConsent, false);
  client.setConsentPreferences = () => Promise.reject(new Error('falha consentimento'));
  p.querySelector('[data-save]').checked = true;
  p.querySelector('[data-action=save-consents]').click();
  await tick();
  assert.equal(events.length, 2);
  assert.match(p.querySelector('[data-status]').textContent, /falha consentimento/);
  mounted.destroy(); dom.window.close();
});

test('consentimento Vida rejeita saved:false e valores divergentes sem evento positivo ou sincronização', async () => {
  const client = mock();
  const local = { value: structuredClone(empty) };
  const { dom, mounted } = mount(client, local);
  const events = [];
  dom.window.addEventListener('euplus:account-consent-changed', (event) => events.push(event.detail));
  const p = mounted.panel;
  p.querySelector('[data-action=login]').click();
  p.querySelector('[data-login] input[name=email]').value = 'pessoa@example.com';
  p.querySelector('[data-action=request-login]').click();
  await tick();
  p.querySelector('[data-login] input[name=code]').value = '111111';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();
  p.querySelector('[data-save]').checked = false;
  await tick();
  const readsBefore = client.calls.filter((call) => call[0] === 'mfGetLearningState').length;
  const writesBefore = client.calls.filter((call) => call[0] === 'mfSaveLearningState').length;

  client.setConsentPreferences = (save, news) => {
    client.calls.push(['mfSetConsentPreferences', save, news]);
    return Promise.resolve({ saved: false, saveProgressConsent: save, newsConsent: news });
  };
  p.querySelector('[data-action=save-consents]').click(); await tick();
  assert.equal(events.length, 0);
  assert.equal(mounted.coordinator.isOptedIn(), true, 'a resposta negativa não deve aplicar opt-out escolhido');
  assert.equal(client.calls.filter((call) => call[0] === 'mfGetLearningState').length, readsBefore);
  assert.equal(client.calls.filter((call) => call[0] === 'mfSaveLearningState').length, writesBefore);
  assert.match(p.querySelector('[data-status]').textContent, /não salvas/i);

  client.setConsentPreferences = (save, news) => {
    client.calls.push(['mfSetConsentPreferences', save, news]);
    return Promise.resolve({ saved: true, saveProgressConsent: save, newsConsent: !news });
  };
  p.querySelector('[data-action=save-consents]').click(); await tick();
  assert.equal(events.length, 0);
  assert.equal(client.calls.filter((call) => call[0] === 'mfGetLearningState').length, readsBefore);
  assert.equal(client.calls.filter((call) => call[0] === 'mfSaveLearningState').length, writesBefore);
  assert.match(p.querySelector('[data-status]').textContent, /não salvas/i);
  mounted.destroy(); dom.window.close();
});

test('preferências Vida não permitem dois envios concorrentes nem mudança do valor pendente', async () => {
  const client = mock();
  let resolvePreferences;
  client.setConsentPreferences = (save, news) => {
    client.calls.push(['mfSetConsentPreferences', save, news]);
    return new Promise((resolve) => { resolvePreferences = resolve; });
  };
  const local = { value: structuredClone(empty) };
  const { dom, mounted } = mount(client, local);
  const events = [];
  dom.window.addEventListener('euplus:account-consent-changed', (event) => events.push(event.detail));
  const p = mounted.panel;
  p.querySelector('[data-action=login]').click();
  p.querySelector('[data-login] input[name=email]').value = 'pessoa@example.com';
  p.querySelector('[data-action=request-login]').click(); await tick();
  p.querySelector('[data-login] input[name=code]').value = '111111';
  p.querySelector('[data-login]').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(); await tick();

  const save = p.querySelector('[data-save]');
  const news = p.querySelector('[data-news]');
  const submit = p.querySelector('[data-action=save-consents]');
  save.checked = false;
  submit.click();
  assert.equal(save.disabled, true);
  assert.equal(news.disabled, true);
  assert.equal(submit.disabled, true);
  submit.click();
  assert.equal(client.calls.filter((call) => call[0] === 'mfSetConsentPreferences').length, 1);

  resolvePreferences({ saved: true, saveProgressConsent: false, newsConsent: false });
  await tick(); await tick();
  assert.equal(save.disabled, false);
  assert.equal(news.disabled, false);
  assert.equal(submit.disabled, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].saveProgressConsent, false);
  assert.equal(mounted.coordinator.isOptedIn(), false);
  mounted.destroy(); dom.window.close();
});

test('OTP de cadastro pendente só pode concluir com o mesmo e-mail solicitado', async () => {
  const client = mock();
  const local = { value: structuredClone(empty) };
  const { dom, mounted } = mount(client, local);
  const p = mounted.panel;
  p.querySelector('[data-action=register]').click();
  const form = p.querySelector('[data-registration]');
  form.elements.email.value = 'primeiro@example.com';
  form.elements.email.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  form.querySelector('[data-action=request-registration]').click();
  await tick();
  form.elements.email.value = 'outro@example.com';
  form.elements.firstName.value = 'Pessoa';
  form.elements.currentRole.value = 'Analista';
  form.elements.desiredRole.value = 'Gestora';
  form.elements.code.value = '123456';
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  await tick();
  assert.equal(client.calls.some((entry) => entry[0] === 'mfRegisterAccount'), false);
  assert.match(p.querySelector('[data-status]').textContent, /mesmo e-mail/);
  mounted.destroy(); dom.window.close();
});
