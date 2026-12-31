const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const recoveryApi = require('../integrada/euplus-legacy-recovery.js');

const FRONT_ID = 'vida';
const REQUIRED = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };

class MapStorage {
  constructor(entries) { this.data = new Map(Object.entries(entries || {})); this.reads = []; }
  getItem(key) { this.reads.push(key); return this.data.has(key) ? this.data.get(key) : null; }
}

function stateWithMarker(marker) {
  return { ...REQUIRED, modules: { marker: { value: marker } } };
}

test('recuperação legada montada em jsdom reage ao signalMode sem ReferenceError e sem cruzar frentes', () => {
  const dom = new JSDOM('<!doctype html><main data-euplus-legacy-recovery></main>', { url: 'http://localhost/' + FRONT_ID + '/' });
  const { window } = dom;
  let mode = 'temporary';
  const storage = new MapStorage({ [recoveryApi.keyFor(FRONT_ID).key]: JSON.stringify(stateWithMarker(FRONT_ID)) });
  const mounted = recoveryApi.mountLegacyRecovery({
    root: window.document.querySelector('[data-euplus-legacy-recovery]'),
    eventTarget: window,
    frontId: FRONT_ID,
    storage,
    getMode: () => mode,
    getState: () => stateWithMarker('current'),
    normalizeLegacy: (value) => value,
    replaceState: () => true,
  });
  const root = mounted.root;
  assert.equal(root.querySelector('[data-open]').hidden, false, 'aluno novo vê apenas a entrada opcional da recuperação');
  assert.equal(root.querySelector('.euplus-legacy-recovery').hidden, true, 'detalhes legados ficam recolhidos por padrão');
  root.querySelector('[data-open]').click();
  const consent = root.querySelector('[data-consent]');
  const read = root.querySelector('[data-read]');

  assert.equal(root.hidden, false);
  assert.throws(() => mounted.recovery.read(), /Confirmação explícita/);
  assert.equal(storage.reads.length, 0, 'nenhuma cópia é lida antes da confirmação');

  consent.checked = true;
  consent.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(read.disabled, false);
  assert.doesNotThrow(() => read.click());
  assert.equal(mounted.recovery.confirmed, true);
  assert.deepEqual(storage.reads, ['euplus.' + FRONT_ID + '.progress.v1']);
  assert.match(root.querySelector('[data-status]').textContent, /Cópia lida e validada/);

  assert.doesNotThrow(() => window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { mode: 'account', frontId: 'outra-frente' } })));
  assert.equal(mounted.recovery.confirmed, true, 'signal de outra frente não descarta esta recuperação');

  mode = 'account';
  assert.doesNotThrow(() => window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail: { mode, frontId: FRONT_ID } })));
  assert.equal(root.hidden, true);
  assert.equal(mounted.recovery.confirmed, false, 'entrada em conta limpa a recuperação temporária');

  mode = 'temporary';
  mounted.setMode();
  assert.equal(root.hidden, false);
  assert.doesNotThrow(() => mounted.recovery.confirm(true));
  dom.window.close();
});
