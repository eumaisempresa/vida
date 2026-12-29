const assert = require('node:assert/strict');
const test = require('node:test');
const ui = require('../integrada/euplus-sync-ui.js');
const empty = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };

test('guard de identidade V22 limpa estado ao trocar de conta', () => {
  let state = { modules: { a: { concluida: true } }, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  const client = { saveLearningState: async () => ({ saved: true, revision: 1 }) };
  const coordinator = ui.createCoordinator({ client, getState: () => state, clearState: () => { state = structuredClone(empty); } });
  coordinator.setIdentity('a@example.com'); coordinator.setIdentity('b@example.com');
  assert.deepEqual(state, empty); coordinator.close();
});

test('identidade ausente é rejeitada e não cria sessão implícita', () => {
  const coordinator = ui.createCoordinator({ client: { saveLearningState: async () => ({ saved: true }) }, getState: () => empty });
  assert.throws(() => coordinator.setIdentity(''), /Identidade ausente/); coordinator.close();
});
