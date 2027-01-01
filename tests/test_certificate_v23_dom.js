const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function waitFor(predicate, limit = 30) {
  for (let index = 0; index < limit; index += 1) {
    if (predicate()) return true;
    await tick();
  }
  return predicate();
}
const courseId = 'curso-01';
const state = { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
const DISPLAY_TOKEN = 'd'.repeat(64);

function fetchFixture(url) {
  const relative = String(url).replace(/^https?:\/\/[^/]+\//, '').replace(/^\.\//, '');
  const file = path.join(ROOT, relative);
  return Promise.resolve({ ok: fs.existsSync(file), status: fs.existsSync(file) ? 200 : 404, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) });
}

function setup(enabled, client) {
  const dom = new JSDOM('<!doctype html><p id="save-status"></p><button id="export-backup" hidden></button><button id="clear-data" hidden></button><main id="app" tabindex="-1"></main>', { url: 'https://trilhas.example/vida/', runScripts: 'outside-only' });
  dom.window.fetch = fetchFixture;
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.EUPlusMF_CERTIFICATE_ENABLED = enabled;
  dom.window.EUPlusActiveCourseClient = client;
  dom.window.eval(read('progress.js'));
  dom.window.eval(read('app.js'));
  return dom;
}

function makeClient(calls, overrides = {}) {
  return {
    isEnabled: true,
    isOptedIn: () => true,
    getSessionToken: () => 'session-private',
    getFinalAvailabilityReadOnly: async (id) => { calls.push(['availability', id]); return overrides.availability || { available: true, frontId: 'vida', courseId: id }; },
    getFinalAssessment: async (id) => { calls.push(['content', id]); return overrides.content || { available: true, frontId: 'vida', courseId: id, mode: 'legacy_written', title: 'Prova oficial', challenge: 'Desafio oficial', deliverable: 'Evidência', rubric: ['a', 'b', 'c'], minTextChars: 150, minJustificationChars: 80 }; },
    startFinalAssessment: async (id) => { calls.push(['start', id]); return overrides.start || { started: true, attemptToken: 'attempt-private', expiresAt: '2099-01-01T00:00:00Z', mode: 'legacy_written', minTextChars: 150, minJustificationChars: 80 }; },
    submitFinalAssessment: async (token, data, id) => { calls.push(['submit', token, data, id]); return overrides.submit || { submitted: true, replayed: false, score: 85, passed: true, feedback: 'Aprovada.', status: { submitted: true, complete: true, passed: true, score: 85 } }; },
    getCourseCertificationStatus: async (id) => { calls.push(['status', id]); return overrides.status || { courseId: id, eligible: true, certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 85 } }; },
    setCertificateConsent: async (value) => { calls.push(['issue-consent', value]); return { saved: true, certificateConsent: value, certificateIssueConsent: value }; },
    setCertificateDisplayConsent: async (value) => { calls.push(['display-consent', value]); return { saved: true, certificateDisplayConsent: value, revocationTokens: value ? [DISPLAY_TOKEN] : [] }; },
    issueCourseCertificate: async (id, name) => { calls.push(['issue', id, name]); return overrides.issue || { issued: true, replayed: false, verificationCode: 'EU-123', issuedAt: '2099-01-01T00:00:00Z', printedName: name, displayRevocationToken: DISPLAY_TOKEN, operationalLink: 'https://private.example/operations' }; },
  };
}

async function show(dom, hash) {
  for (let index = 0; index < 20; index += 1) await tick();
  assert.equal(dom.window.EUPlusFrontStagingBridge.replaceLearningState(state), true);
  dom.window.location.hash = hash;
  dom.window.dispatchEvent(new dom.window.Event('hashchange'));
  await tick(); await tick();
}

function fillOfficialAssessment(dom) {
  const doc = dom.window.document;
  const answer = doc.querySelector(`#assessment-official-${courseId}`);
  const justification = doc.querySelector(`#assessment-official-justification-${courseId}`);
  answer.value = 'x'.repeat(160); answer.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(90); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  doc.querySelectorAll('.rubric input[type="checkbox"]').forEach((input) => { input.checked = true; input.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
}

test('DOM: envio e autoavaliação começam desabilitados e só habilitam com mínimos locais', async () => {
  const dom = setup(true, makeClient([]));
  await show(dom, `#prova/${courseId}`);
  const official = dom.window.document.querySelector('.assessment-card');
  const start = Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial');
  const submit = Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial');
  const local = Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Registrar autoavaliação local');
  assert.equal(start.disabled, false);
  assert.equal(submit.disabled, true);
  assert.equal(local.disabled, true);
  const answer = dom.window.document.querySelector(`#assessment-local-${courseId}`);
  const justification = dom.window.document.querySelector(`#assessment-local-justification-${courseId}`);
  answer.value = 'x'.repeat(150); answer.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(local.disabled, true);
  justification.value = 'y'.repeat(80); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(local.disabled, false);
  assert.equal(submit.disabled, true);
  dom.window.close();
});

test('DOM: mini-prova local vazia permanece separada e não é exigida para iniciar a tentativa', async () => {
  const dom = setup(true, makeClient([]));
  await show(dom, `#prova/${courseId}`);
  const doc = dom.window.document;
  assert.equal(doc.querySelector(`#assessment-local-${courseId}`).value, '');
  assert.equal(doc.querySelector(`#assessment-official-${courseId}`).value, '');
  assert.equal(doc.querySelector('button.button-secondary').disabled, true);
  assert.equal(Array.from(doc.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial').disabled, false);
  dom.window.close();
});
test('DOM: envio oficial só habilita após tentativa, textos e rubrica preenchidos', async () => {
  const calls = []; const dom = setup(true, makeClient(calls));
  await show(dom, `#prova/${courseId}`);
  const official = dom.window.document.querySelector('.assessment-card');
  const start = Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial');
  const submit = Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial');
  assert.equal(submit.disabled, true);
  start.click(); await tick();
  assert.equal(submit.disabled, true);
  const answer = dom.window.document.querySelector(`#assessment-official-${courseId}`);
  const justification = dom.window.document.querySelector(`#assessment-official-justification-${courseId}`);
  answer.value = 'x'.repeat(150); answer.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  justification.value = 'y'.repeat(80); justification.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(submit.disabled, false);
  submit.click(); await tick();
  assert.equal(calls.some((entry) => entry[0] === 'submit'), true);
  dom.window.close();
});

test('DOM: flag de certificado fechada não bloqueia a prova, mas mantém emissão sem RPC', async () => {
  const calls = []; const dom = setup(false, makeClient(calls));
  await show(dom, `#prova/${courseId}`);
  const start = Array.from(dom.window.document.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial');
  assert.ok(start);
  start.click();
  await tick();
  assert.ok(calls.some((entry) => entry[0] === 'content'));
  assert.ok(calls.some((entry) => entry[0] === 'start'));
  await show(dom, `#certificado/${courseId}`);
  assert.equal(dom.window.document.querySelector('.certificate-wrap > .panel.no-print').hidden, false);
  assert.equal(dom.window.document.querySelector('.certificate-wrap .certificate-disabled-notice').getAttribute('role'), 'status');
  assert.match(dom.window.document.querySelector('.certificate-wrap').textContent, /Emissão indisponível/i);
  await tick();
  assert.equal(calls.some((entry) => entry[0] === 'issue' || entry[0] === 'status'), false);
  dom.window.close();
});

test('DOM: prova oficial usa start legacy_written, payload de três scores e token somente em memória', async () => {
  const calls = []; const dom = setup(true, makeClient(calls));
  await show(dom, `#prova/${courseId}`);
  const official = dom.window.document.querySelector('.assessment-card');
  Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial').click(); await tick();
  assert.equal(calls.filter((entry) => entry[0] === 'availability').length >= 1, true);
  assert.equal(calls.filter((entry) => entry[0] === 'content').length >= 1, true);
  assert.equal(calls.at(-1)[0], 'start');
  for (let index = 0; index < 20 && Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial').hidden; index += 1) await tick();
  fillOfficialAssessment(dom);
  Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial').click(); await tick(); await tick(); await tick(); await tick();
  const submission = calls.find((entry) => entry[0] === 'submit');
  assert.ok(submission);
  assert.equal(submission[1], 'attempt-private');
  assert.deepEqual(JSON.parse(JSON.stringify(submission[2])), { text: 'x'.repeat(160), justification: 'y'.repeat(90), rubricScores: [true, true, true] });
  assert.equal(submission[3], courseId);
  assert.equal('answer' in submission[2], false);
  assert.equal('rubric' in submission[2], false);
  assert.equal(dom.window.document.documentElement.outerHTML.includes('attempt-private'), false);
  assert.equal(dom.window.document.body.textContent.includes('attempt-private'), false);
  dom.window.close();
});

test('DOM: início com modo diferente do conteúdo não abre a tentativa', async () => {
  const calls = []; const dom = setup(true, makeClient(calls, { start: { started: true, attemptToken: 'attempt-private', mode: 'official', minTextChars: 150, minJustificationChars: 80 } }));
  await show(dom, `#prova/${courseId}`);
  const official = dom.window.document.querySelector('.assessment-card');
  Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial').click(); await tick(); await tick();
  assert.equal(Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial').hidden, true);
  dom.window.close();
});

test('DOM: certificado usa status submetido, consentimentos remotos separados e aceita replay/link sem exibi-los', async () => {
  const calls = []; const dom = setup(true, makeClient(calls));
  await show(dom, `#certificado/${courseId}`);
  assert.equal(dom.window.document.querySelector(`#certificate-name-${courseId}`).required, true);
  assert.ok(calls.map((entry) => entry[0]).every((kind) => kind === 'status'));
  const issueConsent = dom.window.document.querySelector(`#certificate-consent-${courseId}`);
  const displayConsent = dom.window.document.querySelector(`#certificate-public-consent-${courseId}`);
  issueConsent.click(); displayConsent.click();
  const name = dom.window.document.querySelector(`#certificate-name-${courseId}`); name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const issue = dom.window.document.querySelector('.certificate-wrap button.button-primary');
  assert.equal(await waitFor(() => issue.disabled === false), true, 'emissão só habilita depois de os dois consentimentos serem confirmados');
  assert.ok(calls.some((entry) => entry[0] === 'issue-consent' && entry[1] === true));
  assert.ok(calls.some((entry) => entry[0] === 'display-consent' && entry[1] === true));
  issue.click();
  await tick(); await tick(); await tick(); await tick();
  assert.ok(calls.some((entry) => entry[0] === 'status'));
  assert.ok(calls.some((entry) => entry[0] === 'issue-consent' && entry[1] === true));
  assert.ok(calls.some((entry) => entry[0] === 'display-consent' && entry[1] === true));
  assert.ok(calls.some((entry) => entry[0] === 'issue'));
  assert.equal(calls.some((entry) => entry[0] === 'start' || entry[0] === 'submit'), false);
  const text = dom.window.document.body.textContent;
  assert.match(text, /EU-123/);
  assert.equal(text.includes(DISPLAY_TOKEN), false);
  assert.equal(text.includes('private.example'), false);
  issueConsent.click();
  assert.equal(dom.window.document.querySelector('.certificate-issued'), null);
  dom.window.close();
});

test('DOM: emissão privada sem token público funciona com o consentimento de display desmarcado', async () => {
  const calls = [];
  const privateIssue = { issued: true, replayed: false, verificationCode: 'VIDA-PRIVATE', issuedAt: '2099-01-01T00:00:00Z', printedName: 'Pessoa Exemplo' };
  const dom = setup(true, makeClient(calls, { issue: privateIssue }));
  await show(dom, `#certificado/${courseId}`);
  const issueConsent = dom.window.document.querySelector(`#certificate-consent-${courseId}`);
  issueConsent.click();
  const name = dom.window.document.querySelector(`#certificate-name-${courseId}`); name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const issue = dom.window.document.querySelector('.certificate-wrap button.button-primary');
  assert.equal(await waitFor(() => issue.disabled === false), true, 'emissão privada exige confirmação remota do aceite, não do display');
  assert.equal(calls.some((entry) => entry[0] === 'display-consent' && entry[1] === true), false);
  issue.click();
  await tick(); await tick(); await tick();
  assert.equal(calls.some((entry) => entry[0] === 'issue'), true);
  assert.equal(calls.some((entry) => entry[0] === 'display-consent' && entry[1] === true), false);
  assert.match(dom.window.document.body.textContent, /VIDA-PRIVATE/);
  assert.equal(dom.window.document.documentElement.outerHTML.includes('undefined'), false);
  dom.window.close();
});

test('DOM: nota remota acima de 100 bloqueia status de emissão e submissão não aprova', async () => {
  const statusCalls = [];
  const statusDom = setup(true, makeClient(statusCalls, { status: { courseId, eligible: true, certificateConsent: true, finalAssessment: { submitted: true, complete: true, passed: true, score: 101 } } }));
  await show(statusDom, `#certificado/${courseId}`);
  statusDom.window.document.querySelector(`#certificate-consent-${courseId}`).click();
  statusDom.window.document.querySelector(`#certificate-name-${courseId}`).value = 'Pessoa Exemplo';
  statusDom.window.document.querySelector('.certificate-wrap button.button-primary').click();
  await tick(); await tick(); await tick();
  assert.equal(statusCalls.some((entry) => entry[0] === 'issue'), false);
  statusDom.window.close();

  const submitCalls = [];
  const submitDom = setup(true, makeClient(submitCalls, { submit: { submitted: true, passed: true, score: 101 } }));
  await show(submitDom, `#prova/${courseId}`);
  const official = submitDom.window.document.querySelector('.assessment-card');
  Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Iniciar tentativa oficial').click(); await tick();
  fillOfficialAssessment(submitDom);
  Array.from(official.querySelectorAll('button')).find((button) => button.textContent === 'Enviar tentativa oficial').click(); await tick(); await tick();
  assert.doesNotMatch(official.querySelector('[role="status"]').textContent, /aprovada pelo backend/i);
  submitDom.window.close();
});

test('DOM: emissões privadas rejeitam token malformado ou data inválida', async () => {
  for (const issue of [
    { issued: true, verificationCode: 'VIDA-BAD-TOKEN', issuedAt: '2099-01-01T00:00:00Z', printedName: 'Pessoa Exemplo', displayRevocationToken: 'bad-token' },
    { issued: true, verificationCode: 'VIDA-BAD-DATE', issuedAt: 'data-inválida', printedName: 'Pessoa Exemplo' }
  ]) {
    const calls = [];
    const dom = setup(true, makeClient(calls, { issue }));
    await show(dom, `#certificado/${courseId}`);
    dom.window.document.querySelector(`#certificate-consent-${courseId}`).click();
    const name = dom.window.document.querySelector(`#certificate-name-${courseId}`); name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    dom.window.document.querySelector('.certificate-wrap button.button-primary').click();
    await tick(); await tick(); await tick();
    assert.equal(dom.window.document.querySelector('.certificate-issued'), null);
    dom.window.close();
  }
});

test('DOM: status sem submitted=true bloqueia emissão; exibição pública não é requisito', async () => {
  const calls = []; const dom = setup(true, makeClient(calls, { status: { courseId, eligible: true, certificateConsent: true, finalAssessment: { complete: true, passed: true, score: 85 } } }));
  await show(dom, `#certificado/${courseId}`);
  const issueConsent = dom.window.document.querySelector(`#certificate-consent-${courseId}`);
  issueConsent.click();
  const name = dom.window.document.querySelector(`#certificate-name-${courseId}`); name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  dom.window.document.querySelector('.certificate-wrap button.button-primary').click();
  await tick(); await tick(); await tick();
  assert.equal(calls.some((entry) => entry[0] === 'issue'), false);
  assert.equal(calls.some((entry) => entry[0] === 'display-consent' && entry[1] === true), false);
  assert.equal(dom.window.document.querySelector('.certificate-wrap button.button-primary').disabled, true);
  assert.match(dom.window.document.querySelector('.certificate-wrap .panel .status-line').textContent, /incompleta ou não aprovada/i);
  dom.window.close();
});


test('DOM: botão de emissão permanece seguro com nome vazio ou aceite desmarcado e usa status oficial', async () => {
  const calls = []; const dom = setup(true, makeClient(calls));
  await show(dom, `#certificado/${courseId}`);
  const issue = dom.window.document.querySelector('.certificate-wrap button.button-primary');
  const name = dom.window.document.querySelector(`#certificate-name-${courseId}`);
  const consent = dom.window.document.querySelector(`#certificate-consent-${courseId}`);
  assert.equal(issue.disabled, true);
  assert.equal(calls.some((entry) => entry[0] === 'issue'), false);
  name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  assert.equal(issue.disabled, true);
  consent.click();
  await tick();
  assert.equal(issue.disabled, false);
  issue.click();
  await tick(); await tick(); await tick();
  assert.ok(calls.some((entry) => entry[0] === 'status'));
  assert.ok(calls.some((entry) => entry[0] === 'issue'));
  dom.window.close();
});

test('DOM: entrega de credencial em emissão pendente sobrevive ao render e documento usa o modelo imprimível aprovado', async () => {
  const calls = []; const dom = setup(true, makeClient(calls));
  dom.window.dispatchEvent(new dom.window.CustomEvent('euplus:access-mode-changed', { detail: { frontId: 'vida', mode: 'account', identityKey: 'conta@example.test' } }));
  await show(dom, `#certificado/${courseId}`);
  const consent = dom.window.document.querySelector(`#certificate-consent-${courseId}`);
  consent.click();
  const name = dom.window.document.querySelector(`#certificate-name-${courseId}`);
  name.value = 'Pessoa Exemplo'; name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  const issue = dom.window.document.querySelector('.certificate-wrap button.button-primary');
  assert.equal(await waitFor(() => issue.disabled === false), true, 'entrega de credencial só começa após o aceite persistido');
  issue.click();
  await tick(); await tick(); await tick(); await tick(); await tick();
  const issued = dom.window.document.querySelector('.certificate-issued');
  assert.ok(issued);
  assert.ok(issued.classList.contains('certificate-paper'));
  assert.match(issued.textContent, /Pessoa Exemplo/);
  assert.match(issued.textContent, /Certificado de Formação/);
  assert.match(issued.textContent, /EU\+ Vida/);
  assert.match(issued.textContent, /Trilha EU\+ Vida/);
  assert.match(issued.textContent, /Carga horária estimada/);
  assert.match(issued.textContent, /Registro de aprendizagem/);
  assert.equal(issued.querySelectorAll('.learning-row').length, 7);
  assert.match(issued.textContent, /Não é diploma/);
  assert.match(issued.textContent, /CRA-ES 28692/);
  assert.match(issued.textContent, /22\/09\/2020/);
  assert.match(issued.textContent, /art. 42 da Lei nº 9.394\/1996/);
  assert.match(issued.textContent, /https:\/\/trilhas\.eumaisempresa\.com\.br\/vida\/validar-certificado\.html/);
  assert.match(issued.textContent, /Você recebeu aqui conteúdo de qualidade/);
  assert.match(issued.textContent, /Contribuição voluntária/);
  assert.match(issued.textContent, /EU-123/);
  assert.ok(issued.querySelector('.signature-image'));
  assert.ok(dom.window.document.querySelector('.private-credential-value'));
  dom.window.close();
});
