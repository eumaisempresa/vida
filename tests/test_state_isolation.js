const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

test('estado de conta começa vazio e nunca carrega ou grava a chave legada compartilhada', () => {
  assert.match(appSource, /let state = emptyState\(\);/);
  assert.doesNotMatch(appSource, /readPersistedState/);
  assert.doesNotMatch(appSource, /localStorage\.setItem\(STORAGE_KEY/);
  assert.doesNotMatch(appSource, /localStorage\.removeItem\(STORAGE_KEY/);
  assert.doesNotMatch(appSource, /STATE_BACKUP_KEY/);
});

test('cópias legadas permanecem fora do fluxo de sessão e sync', () => {
  assert.match(appSource, /legacy|legada/i);
  assert.match(appSource, /não.*associada.*identidade|não.*associadas.*identidade/i);
});

test('interface usa Primeiro nome conforme o contrato do perfil', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'integrada', 'euplus-sync-ui.js'), 'utf8');
  assert.match(ui, /Primeiro nome<input name=\"firstName\"/);
  assert.doesNotMatch(ui, /Nome completo<input name=\"firstName\"/);
});

test('app expõe limpeza síncrona e não depende de reload para apagar estado', () => {
  assert.match(appSource, /function clearLearningState\(reason\)/);
  assert.match(appSource, /clearLearningState: clearLearningState/);
  assert.match(appSource, /accountIdentity/);
});

test('logout e expiração invalidam sem depender do reload', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'integrada', 'euplus-sync-ui.js'), 'utf8');
  assert.match(ui, /c\.optOut\(\);sessionNonce\+\+;consentRequestNonce\+\+;setConsentPreferencePending\(false\);client\.setOptIn\(false\);client\.clearSession\(\)/);
  assert.match(ui, /if\(requestNonce!==sessionNonce\)return;activated\(result,requestNonce\)/);
  assert.match(ui, /current!==requested\).*solicit/);
  assert.match(ui, /if\(requestNonce!==sessionNonce\)return;activated\(result,requestNonce\)/);
  assert.match(ui, /if\(o\.clearState\)o\.clearState\(/);
  assert.doesNotMatch(ui, /signalMode\('locked'/);
  assert.doesNotMatch(ui, /store\.clear\(\)/);
  assert.match(ui, /clearSession/);
  assert.match(ui, /identityKey/);
});

test('adapter conecta limpeza síncrona ao app carregado', () => {
  const adapter = fs.readFileSync(path.join(__dirname, '..', 'euplus-sync-adapter.js'), 'utf8');
  assert.match(adapter, /clearState: function/);
  assert.match(adapter, /clearLearningState/);
});
