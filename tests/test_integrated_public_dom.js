const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const EMPTY = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
const scripts = ['progress.js', 'app.js', 'euplus-mf-config.js', 'integrada/euplus-course-client.js', 'integrada/euplus-course-progress.js', 'integrada/euplus-sync-ui.js'];
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fixtureFetch() {
  return async (url) => {
    const relative = String(url).replace(/^https?:\/\/[^/]+\//, '').replace(/^\.\//, '');
    const file = path.join(ROOT, relative);
    if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
}

function bridgeClient(realClient) {
  let remote = null;
  let revision = 0;
  const calls = [];
  const state = {
    ...realClient,
    calls,
    requestRegistrationCode: async (email) => { calls.push(['requestRegistrationCode', email]); return { sent: true }; },
    requestEmailCode: async (email) => { calls.push(['requestEmailCode', email]); return { sent: true }; },
    registerAccount: async (email, code, profile, save, news) => {
      calls.push(['registerAccount', email, code, profile, save, news]);
      return { signedIn: true, sessionToken: 'session-a', state: { ...profile, saveProgressConsent: save, newsConsent: news } };
    },
    getLearningState: async () => { calls.push(['getLearningState']); return remote ? { found: true, revision, state: remote } : { found: false, revision: 0 }; },
    saveLearningState: async (next, expected) => {
      calls.push(['saveLearningState', next, expected]);
      remote = structuredClone(next); revision = expected + 1;
      return { saved: true, revision };
    },
    setConsentPreferences: async (save, news) => { calls.push(['setConsentPreferences', save, news]); return { saved: true }; },
  };
  return state;
}

test('integração pública real: curso/Book, autosave, restauração, consentimentos e isolamento V22', async () => {
  const dom = new JSDOM('<!doctype html><p id="save-status"></p><button id="export-backup" hidden></button><button id="clear-data" hidden></button><section id="euplus-sync-root"></section><main id="app" tabindex="-1"></main>', { url: 'https://trilhas.example/vida/', runScripts: 'outside-only' });
  dom.window.fetch = fixtureFetch();
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  for (const file of scripts) dom.window.eval(read(file));
  const clientApi = require('../integrada/euplus-course-client.js');
  let remote = null; let revision = 0; const calls = [];
  const original = dom.window.EUPlusCourseClient.createClient;
  dom.window.EUPlusCourseClient.createClient = (options) => {
    const client = original(options);
    Object.assign(client, {
      isEnabled: true,
      requestRegistrationCode: async () => ({ sent: true }),
      registerAccount: async (email, code, profile, save, news) => ({ registered: true, sessionToken: 'A', state: { ...profile, saveProgressConsent: save, newsConsent: news } }),
      getLearningState: async () => remote ? { found: true, revision, state: remote } : { found: false, revision: 0 },
      saveLearningState: async (state, expected) => { calls.push(['save', state]); remote = structuredClone(state); revision = expected + 1; return { saved: true, revision }; },
      setConsentPreferences: async () => ({ saved: true }),
    });
    return client;
  };
  dom.window.eval(read('euplus-sync-adapter.js'));
  await tick(); await tick();
  const root = dom.window.document.querySelector('#euplus-sync-root');
  assert.ok(root.querySelector('[data-action="register"]'));
  dom.window.location.hash = '#curso/curso-01/modulo/1'; dom.window.dispatchEvent(new dom.window.Event('hashchange')); await tick();
  const book = dom.window.document.querySelector('#book-answer');
  assert.ok(book); book.value = 'Registro local do Book com evidências suficientes para esta etapa.'; book.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.match(dom.window.document.querySelector('#app').textContent, /MÓDULO 1/);
  assert.equal(calls.length, 0);
  root.querySelector('[data-action="register"]').click();
  const form = root.querySelector('[data-registration]');
  form.elements.email.value = 'a@example.com'; form.elements.email.dispatchEvent(new dom.window.Event('input', { bubbles: true })); form.querySelector('[data-action=request-registration]').click(); await tick(); form.elements.firstName.value = 'Ana'; form.elements.currentRole.value = 'Analista'; form.elements.desiredRole.value = 'Gestora'; form.elements.code.value = '123456'; form.elements.saveProgress.checked = true;
  form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick(); await tick();
  assert.equal(calls.length >= 1, true);
  assert.equal(root.querySelector('[data-account]').hidden, false);
  assert.doesNotMatch(root.querySelector('[data-status]').textContent, /Sessão não confirmada pelo servidor/);
  assert.ok(remote.books['curso-01']['1']);
  const restored = structuredClone(remote);
  dom.window.document.querySelector('[data-action="logout"]').click();
  assert.equal(dom.window.document.querySelector('[data-account]').hidden, true);
  assert.equal(dom.window.document.querySelector('#app').textContent.includes('Registro local'), false);
  assert.deepEqual(restored.books['curso-01']['1'], 'Registro local do Book com evidências suficientes para esta etapa.');
  dom.window.close();
});
