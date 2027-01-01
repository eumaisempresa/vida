const assert = require('node:assert/strict');
const test = require('node:test');
const { createClient } = require('../integrada/euplus-course-client.js');
const FRONT_ID = 'vida';
const COURSE_ID = 'curso-01';
const ATTEMPT = 'a'.repeat(64);

function makeBridge() {
  let listener;
  const messages = [];
  const response = {
    length: 0,
    postMessage(message, origin) {
      messages.push({ message, origin });
      const payload = message.payload || {};
      let result = { saved: true };
      if (message.action === 'mfStartFinalAssessment') result = { started: true, attemptToken: ATTEMPT };
      if (message.action === 'mfSubmitFinalAssessment') result = { submitted: true, passed: false, score: 40 };
      if (message.action === 'mfSetConsentPreferences') result = { saved: true, saveProgressConsent: payload.saveProgressConsent, newsConsent: payload.newsConsent };
      if (message.action === 'mfSetCertificateConsent') result = { saved: true, certificateConsent: payload.consent, certificateIssueConsent: payload.consent };
      if (message.action === 'mfSetCertificateDisplayConsent') result = { saved: true, certificateDisplayConsent: payload.consent, revocationTokens: [] };
      queueMicrotask(() => listener({ origin, source: response, data: { channel: 'euplus-course-v1', type: 'response', requestId: message.requestId, ok: true, result } }));
    }
  };
  const hostWindow = { location: { href: `https://trilhas.eumaisempresa.com.br/${FRONT_ID}/` }, addEventListener(type, callback) { if (type === 'message') listener = callback; }, removeEventListener() {} };
  const document = {
    createElement() { return { contentWindow: { length: 1, frames: [response] }, style: {}, setAttribute() {}, parentNode: null }; },
    body: { appendChild(frame) { frame.parentNode = this; queueMicrotask(() => listener({ origin: 'https://bridge.test', source: response, data: { channel: 'euplus-course-v1', type: 'ready' } })); } },
    documentElement: { appendChild() {} }
  };
  return { hostWindow, document, messages };
}

test('opt-in bloqueia apenas progresso; sessão, consentimentos e prova oficial permanecem independentes', async () => {
  const bridge = makeBridge();
  const client = createClient({ enabled: true, bridgeUrl: 'https://bridge.test/bridge', bridgeOrigin: 'https://bridge.test', frontId: FRONT_ID, sessionToken: 'synthetic-session', consent: false, certificateEnabled: true, window: bridge.hostWindow, document: bridge.document });
  client.setSessionToken('synthetic-session', { saveProgressConsent: false, emailVerified: true });
  assert.equal(client.getSessionToken(), 'synthetic-session');
  assert.equal(client.isOptedIn(), false);
  const beforeBlocked = bridge.messages.length;
  assert.throws(() => client.getLearningState(), /Opt-in explícito necessário/);
  assert.throws(() => client.saveLearningState({}, 0), /Opt-in explícito necessário/);
  assert.throws(() => client.getCourseProgress(COURSE_ID), /Opt-in explícito necessário/);
  assert.throws(() => client.saveCourseProgress(COURSE_ID, {}), /Opt-in explícito necessário/);
  assert.equal(bridge.messages.length, beforeBlocked, 'operações de progresso não devem chegar à ponte sem opt-in');

  await client.requestRegistrationCode('synthetic@example.test');
  await client.setConsentPreferences(false, false);
  await client.setCertificateConsent(false);
  await client.setCertificateDisplayConsent(false);
  await client.getFinalAssessment(COURSE_ID);
  assert.equal(client.isOptedIn(), false);
  assert.deepEqual(bridge.messages.map((x) => x.message.action), ['mfRequestRegistrationCode', 'mfSetConsentPreferences', 'mfSetCertificateConsent', 'mfSetCertificateDisplayConsent', 'mfGetFinalAssessment']);

  client.setSessionToken('synthetic-session', { saveProgressConsent: true, emailVerified: true });
  assert.equal(client.setOptIn(true), true);
  const started = await client.startFinalAssessment(COURSE_ID);
  assert.equal(started.attemptToken, ATTEMPT);
  client.setOptIn(false);
  assert.equal(client.isOptedIn(), false);
  assert.equal(client.getSessionToken(), 'synthetic-session', 'revogar progresso não encerra a sessão');
  const submitted = await client.submitFinalAssessment(ATTEMPT, { rubricScores: [7, 7, 7] }, COURSE_ID);
  assert.equal(submitted.submitted, true, 'a tentativa oficial em andamento continua válida após revogar progresso');
  assert.equal(bridge.messages.at(-1).message.action, 'mfSubmitFinalAssessment');
});
