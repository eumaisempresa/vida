const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const FRONT_ID = 'vida';
const ROOT = path.join(__dirname, '..');

function loadUi() {
  const dom = new JSDOM('<!doctype html><title>EU+</title><main id="app"></main><p id="save-status"></p><button id="export-backup"></button><button id="clear-data"></button>', {
    url: 'http://localhost/' + FRONT_ID + '/',
    runScripts: 'outside-only',
  });
  const { window } = dom;
  window.confirm = () => true;
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  // The access-mode transitions are synchronous; curriculum loading is deliberately inert here.
  window.fetch = () => new Promise(() => {});
  window.eval(fs.readFileSync(path.join(ROOT, 'progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-progress.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'));
  return dom;
}

function emitUiAccessMode(window, detail) {
  // This is the same real DOM event contract emitted by the sync UI, not a direct bridge call.
  window.dispatchEvent(new window.CustomEvent('euplus:access-mode-changed', { detail }));
}

function stateWithMarker(marker) {
  return { modules: { marker: { value: marker } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
}

test('app carregado reage a eventos DOM reais: A→B, temporário, locked/expiração, limpeza e outra frente', () => {
  const dom = loadUi();
  const { window } = dom;
  const bridge = window.EUPlusFrontStagingBridge;
  assert.equal(bridge.getMode(), 'temporary');

  emitUiAccessMode(window, { mode: 'account', frontId: 'outra-frente', identityKey: 'A' });
  assert.equal(bridge.getMode(), 'temporary', 'evento de outra frente não altera o acesso público desta trilha');

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'A' });
  assert.equal(bridge.getMode(), 'account');
  assert.equal(bridge.replaceLearningState(stateWithMarker('A')), true);
  assert.equal(bridge.getLearningState().modules.marker.value, 'A');

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'B' });
  assert.equal(bridge.getMode(), 'account');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'troca A→B limpa o estado da identidade anterior');

  assert.equal(bridge.replaceLearningState(stateWithMarker('temporary-source')), true);
  emitUiAccessMode(window, { mode: 'temporary', frontId: FRONT_ID });
  assert.equal(bridge.getMode(), 'temporary');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'entrada temporária não conserva estado de conta');
  assert.match(window.document.getElementById('save-status').textContent, /Seu progresso ainda não está sendo salvo na sua conta\. Se fechar ou recarregar esta página, as respostas podem se perder\./);

  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'A' });
  assert.equal(bridge.replaceLearningState(stateWithMarker('logout')), true);
  emitUiAccessMode(window, { mode: 'locked', frontId: FRONT_ID, expiresAt: 'expired' });
  assert.equal(bridge.getMode(), 'temporary');
  assert.equal(Object.keys(bridge.getLearningState().modules).length, 0, 'logout/expiração limpa o estado imediatamente');
  assert.match(window.document.getElementById('save-status').textContent, /Seu progresso ainda não está sendo salvo na sua conta/);

  dom.window.close();
});

test('logout/expiração limpa estado privado sem bloquear conteúdo aberto', () => {
  const dom = loadUi();
  const { window } = dom;
  window.location.hash = '#book/curso-01';
  emitUiAccessMode(window, { mode: 'account', frontId: FRONT_ID, identityKey: 'account-a' });
  // Simula a tela que estava aberta antes de sair, sem depender do carregamento da rede.
  window.document.getElementById('app').innerHTML = '<article><h1>Book do curso</h1><textarea>texto privado</textarea></article>';
  emitUiAccessMode(window, { mode: 'locked', frontId: FRONT_ID, expiresAt: 'expired' });
  const main = window.document.getElementById('app');
  assert.doesNotMatch(main.textContent, /Confirme seu e-mail para acessar/);
  assert.doesNotMatch(main.textContent, /Book do curso/);
  assert.equal(main.querySelector('textarea'), null);
  assert.match(window.document.getElementById('save-status').textContent, /Seu progresso ainda não está sendo salvo na sua conta/);
  dom.window.close();
});
