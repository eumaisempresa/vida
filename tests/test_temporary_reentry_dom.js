const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const tick = () => new Promise((resolve) => setImmediate(resolve));
const empty = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
function client(calls) {
  return { isEnabled: true, setOptIn(v) { calls.opt = v; }, isOptedIn() { return calls.opt; }, setSessionToken(v) { calls.token = v; }, clearSession() { calls.clear++; calls.token = ''; },
    requestRegistrationCode: async () => { calls.registrationRequest++; return {}; }, requestEmailCode: async () => { calls.loginRequest++; return {}; },
    registerAccount: async (email, code, profile, save, news) => { calls.register.push({ email, code, profile, save, news }); return { signedIn: true, sessionToken: 'reg', state: { ...profile, emailVerified: true, saveProgressConsent: save, newsConsent: news } }; },
    confirmEmailCode: async (email, code) => { calls.confirm.push({ email, code }); return { signedIn: true, sessionToken: 'login', state: { email, emailVerified: true, saveProgressConsent: true, newsConsent: false } }; },
    getLearningState: async () => ({ found: false }), saveLearningState: async () => ({ saved: true, revision: 1 }), setConsentPreferences: async () => ({ saved: true }) };
}
function setup(calls, state) { const dom = new JSDOM('<section id="root"></section>'); const box = { value: state || structuredClone(empty) }; const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client: client(calls), frontId: 'vida', getState: () => box.value, clearState: () => { box.value = structuredClone(empty); } }); return { dom, mounted, box }; }

test('V22 exige cadastro ou login reais; não há reentrada temporária nem passe', async () => {
  const calls = { opt: false, token: '', clear: 0, registrationRequest: 0, loginRequest: 0, register: [], confirm: [] }; const x = setup(calls); const p = x.mounted.panel;
  assert.match(p.textContent, /conteúdo aberto/); assert.equal(p.querySelector('[data-action=temporary]'), null); p.querySelector('[data-action=register]').click(); p.querySelector('[data-registration] input[name=email]').value = 'a@example.com'; p.querySelector('[data-registration] input[name=email]').dispatchEvent(new x.dom.window.Event('input', { bubbles: true })); p.querySelector('[data-action=request-registration]').click(); await tick(); assert.equal(calls.registrationRequest, 1);
  const f = p.querySelector('[data-registration]'); f.elements.firstName.value = 'Ana'; f.elements.currentRole.value = 'Analista'; f.elements.desiredRole.value = 'Gestora'; f.elements.code.value = '123456'; f.elements.saveProgress.checked = true; f.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); assert.equal(calls.register.length, 1); assert.equal(calls.register[0].save, true);
  p.querySelector('[data-action=logout]').click(); p.querySelector('[data-action=login]').click(); p.querySelector('[data-login] input[name=email]').value = 'a@example.com'; p.querySelector('[data-action=request-login]').click(); await tick(); p.querySelector('[data-login] input[name=code]').value = '654321'; p.querySelector('[data-login]').dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); assert.deepEqual(calls.confirm[0], { email: 'a@example.com', code: '654321' }); x.mounted.destroy(); x.dom.window.close();
});

test('troca de identidade limpa estado anterior e não aceita troca silenciosa', () => { let state = { modules: { a: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }; const calls = { opt: true, clear: 0 }; const c = ui.createCoordinator({ client: client(calls), getState: () => state, clearState: () => { state = structuredClone(empty); } }); c.setIdentity('a'); c.setIdentity('b'); assert.deepEqual(state, empty); c.close(); });
