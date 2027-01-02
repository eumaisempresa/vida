const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function read(file) { return fs.readFileSync(path.join(ROOT, file), 'utf8'); }
function fixtureFetch() {
  return async (url) => {
    const relative = String(url).replace(/^https?:\/\/[^/]+\//, '').replace(/^\.\//, '');
    const file = path.join(ROOT, relative);
    if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
}

async function createApp(hash = '', { waitForCatalog = true, includeAccessRoot = true } = {}) {
  const dom = new JSDOM(`<!doctype html><a class="skip-link" href="#public-course-summary">Pular para o catálogo</a><header><nav><a href="#trilha" data-nav="trilha">Trilha</a><a href="#volume" data-nav="volume">Meu volume</a></nav></header><section id="euplus-sync-root"></section><p id="save-status"></p><button id="export-backup" hidden></button><button id="clear-data" hidden></button><main id="app" tabindex="-1"></main>`, {
    url: `https://trilhas.example/vida/${hash}`,
    runScripts: 'outside-only',
  });
  if (!includeAccessRoot) dom.window.document.getElementById('euplus-sync-root')?.remove();
  dom.window.fetch = fixtureFetch();
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.eval(read('progress.js'));
  dom.window.eval(read('app.js'));
  if (waitForCatalog) {
    for (let attempt = 0; attempt < 200 && dom.window.EUPlusFrontStagingBridge.getCourses().length !== 10; attempt += 1) await tick();
    assert.equal(dom.window.EUPlusFrontStagingBridge.getCourses().length, 10, 'catálogo deve carregar antes das asserções');
  }
  return dom;
}

async function waitForCatalog(window) {
  for (let attempt = 0; attempt < 200 && window.EUPlusFrontStagingBridge.getCourses().length !== 10; attempt += 1) await tick();
  assert.equal(window.EUPlusFrontStagingBridge.getCourses().length, 10);
}

test('catálogo inicial sem hash ou #trilha não foca main, inclusive após rerenders automáticos', async (t) => {
  for (const hash of ['', '#trilha']) {
    await t.test(hash || 'hash vazio', async () => {
      const dom = await createApp(hash);
      const { document, EUPlusFrontStagingBridge } = dom.window;
      const app = document.querySelector('#app');
      assert.equal(document.activeElement, document.body);
      assert.notEqual(document.activeElement, app);

      EUPlusFrontStagingBridge.clearLearningState('rerender regressivo');
      assert.equal(document.activeElement, document.body, 'clearLearningState rerenderiza sem roubar foco');
      EUPlusFrontStagingBridge.replaceLearningState({ modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} });
      assert.equal(document.activeElement, document.body, 'restauração do estado rerenderiza sem roubar foco');

      dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { frontId: 'vida', mode: 'temporary' } }));
      assert.equal(document.activeElement, document.body, 'mudança automática de modo rerenderiza sem roubar foco');
      dom.window.close();
    });
  }
});

test('transições reais de rota mantêm foco no destino main, inclusive retorno a #trilha', async () => {
  const dom = await createApp();
  const { document, location } = dom.window;
  const app = document.querySelector('#app');

  location.hash = '#curso/curso-01';
  for (let attempt = 0; attempt < 50 && !app.querySelector('.page-heading'); attempt += 1) await tick();
  assert.equal(document.activeElement, app, 'rota real para curso deve focar main');

  location.hash = '#trilha';
  for (let attempt = 0; attempt < 50 && !app.querySelector('.hero'); attempt += 1) await tick();
  assert.equal(document.activeElement, app, 'retorno por transição real à trilha deve focar main');
  dom.window.close();
});

test('hashes #acesso e #euplus-sync-root continuam focando o painel de acesso', async (t) => {
  for (const hash of ['#acesso', '#euplus-sync-root']) {
    await t.test(hash, async () => {
      const dom = await createApp(hash);
      const { document } = dom.window;
      assert.equal(document.activeElement, document.querySelector('#euplus-sync-root'));
      assert.notEqual(document.activeElement, document.querySelector('#app'));
      dom.window.close();
    });
  }
});

test('CSS usa dourado escuro no foco global e preserva largura, offset e foco no painel escuro', () => {
  const styles = read('styles.css');
  const globalFocus = styles.match(/a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible\{([^}]*)\}/);
  assert.ok(globalFocus, 'regra global existente deve continuar aplicada');
  assert.match(globalFocus[1], /outline:3px solid #8a672d/);
  assert.match(globalFocus[1], /outline-offset:3px/);

  const cardFocus = styles.match(/\.course-card:focus-visible,\.module-card:focus-visible\{([^}]*)\}/);
  assert.ok(cardFocus);
  assert.match(cardFocus[1], /outline:3px solid #8a672d/);
  assert.match(cardFocus[1], /outline-offset:3px/);

  const accessStyles = read('integrada/euplus-sync-ui.css');
  assert.match(accessStyles, /\.euplus-sync-panel input:focus, \.euplus-primary:focus, \.euplus-secondary:focus \{ outline: 3px solid #fff0a6; outline-offset: 2px; \}/);
});


test('deep link inicial e mudança durante loading aguardam a tela final antes de focar main', async () => {
  const direct = await createApp('#curso/curso-01', { waitForCatalog: false });
  const directMain = direct.window.document.getElementById('app');
  assert.notEqual(direct.window.document.activeElement, directMain, 'placeholder de loading não deve receber o foco');
  await waitForCatalog(direct.window);
  assert.equal(direct.window.document.activeElement, directMain);
  assert.ok(directMain.querySelector('.page-heading'));
  direct.window.close();

  const changing = await createApp('', { waitForCatalog: false });
  changing.window.location.hash = '#curso/curso-01';
  assert.notEqual(changing.window.document.activeElement, changing.window.document.getElementById('app'));
  await waitForCatalog(changing.window);
  assert.equal(changing.window.document.activeElement, changing.window.document.getElementById('app'));
  changing.window.close();
});

test('os dois hashes de acesso usam main como fallback se o painel não existir, inicial e após mudança', async () => {
  for (const hash of ['#acesso', '#euplus-sync-root']) {
    const initial = await createApp(hash, { includeAccessRoot: false });
    assert.equal(initial.window.document.activeElement, initial.window.document.getElementById('app'));
    initial.window.close();

    const changed = await createApp('', { includeAccessRoot: false });
    const hashChanged = new Promise((resolve) => changed.window.addEventListener('hashchange', resolve, { once: true }));
    changed.window.location.hash = hash;
    await hashChanged;
    assert.equal(changed.window.document.activeElement, changed.window.document.getElementById('app'));
    changed.window.close();
  }
});

test('transições para ambos hashes focam o painel de acesso quando ele existe', async () => {
  const dom = await createApp('');
  const root = dom.window.document.getElementById('euplus-sync-root');
  for (const hash of ['#acesso', '#euplus-sync-root']) {
    const changed = new Promise((resolve) => dom.window.addEventListener('hashchange', resolve, { once: true }));
    dom.window.location.hash = hash;
    await changed;
    assert.equal(dom.window.document.activeElement, root);
  }
  dom.window.close();
});
