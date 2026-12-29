const assert = require('node:assert/strict');
const test = require('node:test');
const { createCoordinator, hasGenuineLearningState, validProfile } = require('../integrada/euplus-sync-ui.js');

const empty = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
const remote = { modules: { curso: { '1': { passed: true } } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };

function coordinator(local, remoteResult, hooks = {}) {
  const client = {
    consentLearning: async () => {},
    getLearningState: async () => remoteResult,
    saveLearningState: async (...args) => { hooks.saveArgs = args; return { saved: true, revision: 2 }; },
  };
  const c = createCoordinator({
    client,
    getState: () => local,
    replaceState: (state) => { hooks.replaced = state; return true; },
    getCourses: () => [],
  });
  c.optIn();
  return { c, hooks };
}

test('estado inicial vazio restaura a conta automaticamente sem sobrescrever o remoto', async () => {
  const { c, hooks } = coordinator(empty, { found: true, revision: 7, state: remote });
  const result = await c.syncAll();
  assert.equal(result.restored, true);
  assert.equal(result.saved, true);
  assert.deepEqual(hooks.replaced, remote);
  assert.equal(hooks.saveArgs, undefined);
});

test('alteração local genuína preserva conflito e exige escolha explícita', async () => {
  const local = { ...empty, books: { curso: { '1': 'anotação local' } } };
  const { c, hooks } = coordinator(local, { found: true, revision: 7, state: remote });
  await assert.rejects(c.syncAll(), (error) => error.conflict === true);
  assert.equal(hooks.replaced, undefined);
  assert.equal(hooks.saveArgs, undefined);
});

test('estado igual ao remoto pode ser confirmado somente por saved true', async () => {
  const { c, hooks } = coordinator(remote, { found: true, revision: 7, state: remote });
  const result = await c.syncAll();
  assert.equal(result.saved, true);
  assert.equal(hooks.saveArgs[1], 7);
});

test('nome composto é aceito e estado vazio não conta como andamento genuíno', () => {
  assert.equal(validProfile({ firstName: 'Ana Maria', currentRole: 'Analista', desiredRole: 'Gestora', email: 'ana@example.com' }), true);
  assert.equal(hasGenuineLearningState(empty), false);
  assert.equal(hasGenuineLearningState(remote), true);
});


test('novo dispositivo com estado remoto ausente salva a sessão local sem importar cópia compartilhada', async () => {
  const local = { ...empty, books: { curso: { '1': 'progresso desta sessão' } } };
  const { c, hooks } = coordinator(local, { found: false });
  const result = await c.syncAll();
  assert.equal(result.saved, true);
  assert.deepEqual(hooks.saveArgs[0], local);
  assert.equal(hooks.saveArgs[1], 0);
});

test('logout/opt-out invalida salvamento em andamento e não confirma sucesso', async () => {
  let resolveSave;
  const client = {
    consentLearning: async () => {},
    getLearningState: async () => ({ found: false }),
    saveLearningState: () => new Promise((resolve) => { resolveSave = resolve; }),
  };
  const c = require('../integrada/euplus-sync-ui.js').createCoordinator({ client, getState: () => empty });
  c.optIn();
  const pending = c.syncAll();
  await new Promise((resolve) => setImmediate(resolve));
  c.optOut();
  resolveSave({ saved: true, revision: 1 });
  assert.deepEqual(await pending, { stale: true });
});

test('snapshot superado por edição recente não é confirmado até o estado atual ser salvo', async () => {
  let local = { ...empty, books: { curso: { '1': 'primeira versão' } } };
  let releaseFirst;
  let saveCalls = 0;
  const confirmations = [];
  const client = {
    consentLearning: async () => {},
    getLearningState: async () => ({ found: false }),
    saveLearningState: async () => {
      saveCalls += 1;
      if (saveCalls === 1) return new Promise((resolve) => { releaseFirst = resolve; });
      return { saved: true, revision: 2 };
    },
  };
  const c = createCoordinator({ client, getState: () => local, onSaved: (result) => confirmations.push(result), debounceMs: 10000 });
  c.optIn();
  const pending = c.syncAll();
  await new Promise((resolve) => setImmediate(resolve));
  local = { ...empty, books: { curso: { '1': 'versão mais recente' } } };
  releaseFirst({ saved: true, revision: 1 });
  assert.deepEqual(await pending, { saved: false, superseded: true, revision: 1 });
  assert.deepEqual(confirmations, []);
  const latest = await c.flushAutosave();
  assert.equal(latest.saved, true);
  assert.equal(saveCalls, 2);
  assert.deepEqual(confirmations, [{ saved: true, revision: 2 }]);
  c.close();
});


test('primeira associação preserva o estado temporário e segunda identidade limpa antes do sync', async () => {
  let local = { modules: {}, books: { curso: { '1': 'rascunho temporário' } }, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const cleared = [];
  const client = { setOptIn() {}, consentLearning: async () => {}, getLearningState: async () => ({ found: false }), saveLearningState: async () => ({ saved: true, revision: 1 }) };
  const c = require('../integrada/euplus-sync-ui.js').createCoordinator({ client, getState: () => local, clearState: () => { cleared.push(true); local = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} }; } });
  c.setIdentity('account-a');
  assert.equal(c.isOptedIn(), true);
  assert.equal(c.setIdentity('account-b'), 'account-b');
  assert.equal(cleared.length, 1);
  assert.deepEqual(local.books, {});
});

test('sync V22 não chama consentimento legacy antes de ler o estado', async () => {
  let consentCalls = 0;
  const client = { consentLearning: () => { consentCalls += 1; throw new Error('rota legacy não deve ser chamada'); }, getLearningState: async () => ({ found: false }), saveLearningState: async () => ({ saved: true, revision: 1 }) };
  const c = createCoordinator({ client, getState: () => empty });
  c.optIn();
  const first = c.syncAll();
  await new Promise(r => setImmediate(r));
  const second = c.syncAll();
  c.optOut();
  const firstResult = await first;
  const secondResult = await second;
  assert.equal(firstResult.saved === true || firstResult.stale === true, true);
  assert.equal(secondResult.saved === true || secondResult.stale === true, true);
  assert.equal(consentCalls, 0);
});


test('logout antes de restore impede mutação e retorna stale', async () => {
  let local = empty;
  let release;
  const remoteState = { ...remote, books: { curso: { '1': 'remoto' } } };
  const client = { consentLearning: async () => {}, getLearningState: async () => ({ found: true, revision: 3, state: remoteState }), saveLearningState: async () => ({ saved: true, revision: 3 }) };
  const c = createCoordinator({ client, getState: () => local, replaceState: (state, isCurrent) => new Promise((resolve) => { release = () => { if (isCurrent()) local = state; resolve(true); }; }) });
  c.optIn();
  const pending = c.syncAll();
  await new Promise((resolve) => setImmediate(resolve));
  c.optOut();
  release();
  assert.deepEqual(await pending, { stale: true });
  assert.deepEqual(local, empty);
});

test('logout durante resolução remota não aplica estado quando adaptador respeita o contrato de guarda', async () => {
  let local = { ...empty, books: { curso: { '1': 'local' } } };
  let release;
  const remoteState = { ...empty, books: { curso: { '1': 'remoto' } }, modules: { curso: { '1': { passed: true } } } };
  const client = { consentLearning: async () => {}, getLearningState: async () => ({ found: true, revision: 4, state: remoteState }), saveLearningState: async () => ({ saved: true, revision: 4 }) };
  const c = createCoordinator({ client, getState: () => local, replaceState: (state, isCurrent) => new Promise((resolve) => { release = () => { if (isCurrent()) local = state; resolve(true); }; }) });
  c.optIn();
  await assert.rejects(c.syncAll(), (error) => error.conflict === true);
  const pending = c.resolveConflict('remote');
  c.optOut();
  release();
  assert.deepEqual(await pending, { stale: true });
  assert.equal(local.books.curso['1'], 'local');
});
