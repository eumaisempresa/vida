const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const ui = require('../integrada/euplus-sync-ui.js');
const { createClient } = require('../integrada/euplus-course-client.js');

const empty = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
const tick = () => new Promise((resolve) => setImmediate(resolve));
function mock(overrides = {}) {
  const calls = []; let opted = false; let state = null; let revision = 0; let token = '';
  return { calls, isEnabled: true,
    setOptIn(v) { opted = v; calls.push(['setOptIn', v]); }, isOptedIn() { return opted; },
    setSessionToken(v) { token = v; calls.push(['setSessionToken', v]); }, clearSession() { token = ''; calls.push(['clearSession']); },
    requestRegistrationCode: async (email) => { calls.push(['requestRegistrationCode', email]); return { sent: true }; },
    requestEmailCode: async (email) => { calls.push(['requestEmailCode', email]); return { sent: true }; },
    registerAccount: async (email, code, profile, save, news) => { calls.push(['registerAccount', email, code, profile, save, news]); return { signedIn: true, sessionToken: 'session', state: { ...profile, emailVerified: true, saveProgressConsent: save, newsConsent: news } }; },
    confirmEmailCode: async (email, code) => { calls.push(['confirmEmailCode', email, code]); return { signedIn: true, sessionToken: 'session', state: { email, emailVerified: true, saveProgressConsent: true, newsConsent: false } }; },
    getLearningState: async () => state ? { found: true, revision, state } : { found: false, revision: 0 },
    saveLearningState: async (next, expected) => { calls.push(['saveLearningState', expected, next]); state = structuredClone(next); revision = expected + 1; return { saved: true, revision }; },
    setConsentPreferences: async (save, news) => { calls.push(['setConsentPreferences', save, news]); return { saved: true, saveProgressConsent: save, newsConsent: news }; },
    ...overrides,
  };
}
function setup(client, local = structuredClone(empty), extra = {}) {
  const dom = new JSDOM('<!doctype html><p id="save-status">Andamento local.</p><section id="root"></section>');
  const box = { value: local };
  const mounted = ui.mount({ root: dom.window.document.querySelector('#root'), client, frontId: 'vida', getState: () => box.value, replaceState: (v, guard) => { if (guard && !guard()) return false; box.value = v; return true; }, clearState: () => { box.value = structuredClone(empty); }, onSaved: (x) => { dom.window.document.querySelector('#save-status').textContent = x.restored ? 'Andamento recuperado da conta.' : 'Andamento salvo na conta.'; }, ...extra });
  return { dom, mounted, box };
}
async function register(panel, dom, save = true) {
  panel.querySelector('[data-action=register]').click();
  const f = panel.querySelector('[data-registration]');
  f.elements.email.value = 'Pessoa@Example.com'; f.elements.email.dispatchEvent(new dom.window.Event('input', { bubbles: true })); f.querySelector('[data-action=request-registration]').click(); await tick(); f.elements.firstName.value = 'Pessoa'; f.elements.currentRole.value = 'Analista'; f.elements.desiredRole.value = 'Gestora'; f.elements.code.value = '123456'; f.elements.saveProgress.checked = save;
  f.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
}

test('logout do cliente real desativa opt-in, limpa sessão e não lança', () => {
  const client = createClient({ frontId: 'vida', enabled: false }); client.setOptIn(true); client.setSessionToken('session', { accountId: 'a' });
  assert.doesNotThrow(() => { client.setOptIn(false); client.clearSession(); });
  assert.equal(client.isOptedIn(), false); assert.equal(client.getSessionToken(), ''); assert.equal(client.getAccountState(), null); assert.throws(() => client.getLearningState(), /Opt-in explícito/); client.dispose();
});

test('conteúdo aberto permanece acessível após logout e novo mount não herda conta', async () => {
  const client = mock(); const first = setup(client); await register(first.mounted.panel, first.dom); assert.equal(first.mounted.panel.querySelector('[data-account]').hidden, false);
  first.mounted.panel.querySelector('[data-action=logout]').click(); assert.equal(first.mounted.panel.querySelector('[data-account]').hidden, true); assert.match(first.mounted.panel.querySelector('[data-status]').textContent, /conteúdo continua aberto/);
  const second = setup(client); assert.equal(second.mounted.panel.querySelector('[data-public]').hidden, false); assert.equal(second.mounted.panel.querySelector('[data-account]').hidden, true); first.mounted.destroy(); second.mounted.destroy(); first.dom.window.close(); second.dom.window.close();
});

test('sessão stale não reaplica salvamento depois de opt-out', async () => {
  let release; let saves = 0; const client = mock({ saveLearningState: () => new Promise((resolve) => { release = resolve; }) });
  const { mounted, dom } = setup(client); const c = mounted.coordinator; c.optIn(); const pending = c.flushAutosave(); await tick(); c.optOut(); release({ saved: true, revision: 1 }); const result = await pending; assert.equal(result.stale, true); assert.equal(saves, 0); mounted.destroy(); dom.window.close();
});

test('salvamento confirmado atualiza faixa e falha não confirma', async () => {
  const client = mock(); const { mounted, dom } = setup(client); await register(mounted.panel, dom, true); assert.equal(dom.window.document.querySelector('#save-status').textContent, 'Andamento salvo na conta.'); mounted.panel.querySelector('[data-action=logout]').click(); mounted.destroy(); dom.window.close();
  const failing = mock({ saveLearningState: async () => ({ saved: false }) }); const x = setup(failing); x.mounted.coordinator.optIn(); await assert.rejects(x.mounted.coordinator.flushAutosave(), /não confirmado/); assert.equal(x.dom.window.document.querySelector('#save-status').textContent, 'Andamento local.'); x.mounted.destroy(); x.dom.window.close();
});

test('estado remoto é restaurado apenas quando o local está vazio', async () => {
  const remote = { modules: { '1': { concluido: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const client = mock({ getLearningState: async () => ({ found: true, revision: 4, state: remote }) }); const x = setup(client); x.mounted.coordinator.optIn(); await x.mounted.coordinator.syncAll(); assert.deepEqual(x.box.value, remote); assert.equal(x.dom.window.document.querySelector('#save-status').textContent, 'Andamento recuperado da conta.'); x.mounted.destroy(); x.dom.window.close();
});

test('conflito exige escolha explícita e não sobrescreve silenciosamente', async () => {
  const client = mock({ getLearningState: async () => ({ found: true, revision: 3, state: { modules: { remote: true }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} } }) }); const x = setup(client, { modules: { local: true }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }); x.mounted.coordinator.optIn(); await assert.rejects(x.mounted.coordinator.syncAll(), /versões diferentes/); await assert.rejects(x.mounted.coordinator.resolveConflict('invalid'), /Escolha local ou remoto/); x.mounted.destroy(); x.dom.window.close();
});

test('callback tardio após logout não altera estado local nem reativa conta', async () => {
  let release; const client = mock({ setConsentPreferences: () => new Promise((resolve) => { release = resolve; }) }); const x = setup(client); await register(x.mounted.panel, x.dom, false); const p = x.mounted.panel; p.querySelector('[data-save]').checked = true; p.querySelector('[data-action=save-consents]').click(); p.querySelector('[data-action=logout]').click(); release({ saved: true }); await tick(); assert.equal(p.querySelector('[data-account]').hidden, true); assert.notEqual(p.querySelector('[data-status]').textContent, 'Preferências salvas.'); x.mounted.destroy(); x.dom.window.close();
});

test('cadastro sem autorização mantém sessão local e autorização posterior é explícita', async () => {
  const client = mock(); const x = setup(client); await register(x.mounted.panel, x.dom, false); assert.equal(client.calls.some((c) => c[0] === 'saveLearningState'), false); assert.equal(x.mounted.coordinator.isOptedIn(), false); const p = x.mounted.panel; p.querySelector('[data-save]').checked = true; p.querySelector('[data-news]').checked = false; p.querySelector('[data-action=save-consents]').click(); await tick(); assert.equal(x.mounted.coordinator.isOptedIn(), true); assert.equal(client.calls.some((c) => c[0] === 'setConsentPreferences' && c[1] === true && c[2] === false), true); assert.equal(client.calls.some((c) => c[0] === 'saveLearningState'), true); x.mounted.destroy(); x.dom.window.close();
});

test('callback tardio de cadastro após logout não chama setSessionToken nem reativa conta', async () => {
  let release;
  const client = mock({ registerAccount: () => new Promise((resolve) => { release = resolve; }) });
  const x = setup(client); const p = x.mounted.panel;
  p.querySelector('[data-action=register]').click();
  const f = p.querySelector('[data-registration]');
  f.elements.email.value = 'a@example.com'; f.elements.email.dispatchEvent(new x.dom.window.Event('input', { bubbles: true }));
  p.querySelector('[data-action=request-registration]').click(); await tick();
  f.elements.firstName.value = 'Ana'; f.elements.currentRole.value = 'Analista'; f.elements.desiredRole.value = 'Gestora'; f.elements.code.value = '123456';
  f.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  p.querySelector('[data-action=logout]').click();
  release({ registered: true, sessionToken: 'late', state: { email: 'a@example.com', saveProgressConsent: true } }); await tick();
  assert.equal(p.querySelector('[data-account]').hidden, true);
  assert.equal(client.calls.some((c) => c[0] === 'setSessionToken'), false);
  x.mounted.destroy(); x.dom.window.close();
});

test('callback tardio de login A não reativa depois da troca para B', async () => {
  let releaseA; const client = mock({
    confirmEmailCode: (email) => email === 'a@example.com' ? new Promise((resolve) => { releaseA = resolve; }) : Promise.resolve({ signedIn: true, sessionToken: 'B', state: { email: 'b@example.com', saveProgressConsent: false } }),
  });
  const x = setup(client); const p = x.mounted.panel;
  p.querySelector('[data-action=login]').click(); const f = p.querySelector('[data-login]');
  f.elements.email.value = 'a@example.com'; p.querySelector('[data-action=request-login]').click(); await tick(); f.elements.code.value = '111111'; f.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true }));
  p.querySelector('[data-action=logout]').click(); p.querySelector('[data-action=login]').click(); f.elements.email.value = 'b@example.com'; p.querySelector('[data-action=request-login]').click(); await tick(); f.elements.code.value = '222222'; f.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
  releaseA({ signedIn: true, sessionToken: 'A-late', state: { email: 'a@example.com', saveProgressConsent: true } }); await tick();
  assert.equal(p.querySelector('[data-account-label]').textContent, 'Conta ativa: b@example.com');
  assert.deepEqual(client.calls.filter((c) => c[0] === 'setSessionToken'), [['setSessionToken', 'B']]);
  x.mounted.destroy(); x.dom.window.close();
});

test('login recusa confirmar OTP com e-mail diferente do e-mail solicitado', async () => {
  const client = mock(); const x = setup(client); const p = x.mounted.panel;
  p.querySelector('[data-action=login]').click(); const f = p.querySelector('[data-login]');
  f.elements.email.value = 'a@example.com'; p.querySelector('[data-action=request-login]').click(); await tick();
  f.elements.email.value = 'b@example.com'; f.elements.code.value = '123456'; f.dispatchEvent(new x.dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick();
  assert.equal(client.calls.some((c) => c[0] === 'confirmEmailCode'), false);
  assert.match(p.querySelector('[data-status]').textContent, /código pertence ao e-mail/i);
  x.mounted.destroy(); x.dom.window.close();
});

test('sessão com saveConsent falso mostra andamento local não sincronizado', async () => {
  const client = mock({ registerAccount: async (email, code, profile, save, news) => ({ registered: true, sessionToken: 'local-only', state: { ...profile, saveProgressConsent: false, newsConsent: news } }) });
  const x = setup(client); await register(x.mounted.panel, x.dom, false);
  assert.equal(client.calls.some((c) => c[0] === 'setOptIn' && c[1] === false), true);
  assert.match(x.mounted.panel.querySelector('[data-status]').textContent, /progresso continua somente nesta sessão/i);
  x.mounted.destroy(); x.dom.window.close();
});
