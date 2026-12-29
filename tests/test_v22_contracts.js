const assert = require('node:assert/strict');
const test = require('node:test');
const client = require('../integrada/euplus-course-client.js');
const validationClient = require('../validacao/euplus-course-client.js');
const fs = require('node:fs');
const path = require('node:path');

const keys = (value) => Object.keys(value).sort();

test('cadastro V22 envia exatamente os cinco campos confirmados', () => {
  const payload = client.registerAccountPayload(
    'Pessoa@Example.com',
    '123456',
    { firstName: 'Pessoa', currentRole: 'Analista', desiredRole: 'Gestora', email: 'Pessoa@Example.com', whatsapp: '+55 11 99999-9999', extra: 'não enviar' },
    true,
    false,
  );
  assert.deepEqual(keys(payload), ['code', 'email', 'newsConsent', 'profile', 'saveProgressConsent']);
  assert.equal(payload.email, 'pessoa@example.com');
  assert.equal(payload.code, '123456');
  assert.deepEqual(keys(payload.profile).sort(), ['currentRole', 'desiredRole', 'email', 'firstName', 'whatsapp']);
  assert.equal(payload.saveProgressConsent, true);
  assert.equal(payload.newsConsent, false);
});

test('cadastro V22 rejeita código que não tenha seis dígitos', () => {
  assert.throws(() => client.registerAccountPayload('a@example.com', '12345', {
    firstName: 'A', currentRole: 'R', desiredRole: 'D', email: 'a@example.com', whatsapp: '',
  }, true, false), /6 dígitos/);
});

test('mfSaveCourseProgress não envia consent legado nem outros campos', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'integrada/euplus-course-client.js'), 'utf8');
  assert.match(source, /Object\.assign\(base, \{ progress: whitelistProgress\(progress\) \}\)/);
  assert.doesNotMatch(source, /Object\.assign\(base, \{ progress: whitelistProgress\(progress\), consent: true \}\)/);
});

test('mfSaveLearningState V22 envia apenas payload confirmado e limita 18.000 caracteres', () => {
  const payload = client.saveLearningStatePayload('session', 'vida', { modules: {}, books: {} }, 7);
  assert.deepEqual(keys(payload), ['expectedRevision', 'frontId', 'sessionToken', 'state']);
  assert.equal(payload.expectedRevision, 7);
  assert.throws(() => client.saveLearningStatePayload('session', 'vida', { text: 'x'.repeat(18001) }, 0), /18\.000/);
  const source = fs.readFileSync(path.join(__dirname, '..', 'integrada/euplus-course-client.js'), 'utf8');
  assert.doesNotMatch(source, /mfSaveLearningState', \{ sessionToken, frontId: settings\.frontId, expectedRevision: expectedRevision == null \? 0 : expectedRevision, state, consent: true \}/);
});

test('UI usa e-mail e código validados ao chamar cadastro V22', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'integrada/euplus-sync-ui.js'), 'utf8');
  assert.match(source, /client\.registerAccount\(pr\.email,reg\.elements\.code\.value,pr,reg\.elements\.saveProgress\.checked,reg\.elements\.news\.checked\)/);
  assert.match(source, /function sanitizeProfile/);
});

test('métodos legacy de perfil e aprendizado exigem escolha explícita', async () => {
  const instance = client.createClient({ frontId: 'vida', enabled: false });
  await assert.rejects(instance.saveProfile({ firstName: 'A', currentRole: 'R', desiredRole: 'D' }), /Escolha explicitamente/);
  await assert.rejects(instance.consentLearning(), /escolha explícita/);
  instance.dispose();
});

test('cliente de validação não envia consentimento implícito e certificado mantém gate', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'validacao/euplus-course-client.js'), 'utf8');
  assert.doesNotMatch(source, /mfSaveStudentProfile', \{ sessionToken, frontId: settings\.frontId, profile: clean, consent: true \}/);
  assert.doesNotMatch(source, /Object\.assign\(base, \{ progress: whitelistProgress\(progress\), consent: true \}\)/);
  assert.doesNotMatch(source, /mfIssueCourseCertificate', Object\.assign\(coursePayload\(courseId\), \{ consent: true/);
  assert.match(source, /certificateConsent !== true/);
  const instance = validationClient.createClient({ frontId: 'vida', enabled: false, consent: true, sessionToken: 's' });
  return assert.rejects(instance.saveCourseProgress('curso-01', {}), /desabilitada|ponte/)
    .then(() => assert.rejects(instance.issueCourseCertificate('curso-01', { complete: true }, true), /indisponível|ativação/))
    .finally(() => instance.dispose());
});

test('emissão integrada é localmente bloqueada sem flag, sessão ou consentimento e guest nunca faz RPC', async () => {
  const instance = client.createClient({ frontId: 'vida', enabled: false, consent: true });
  assert.equal(instance.isCertificateEnabled(), false);
  await assert.rejects(instance.issueCourseCertificate('curso-01', 'Pessoa Exemplo', true, {
    modules: { '1': { passed: true } }, books: { '1': 'texto' }, score: 100,
  }), /indisponível|ativação/);
  await assert.rejects(instance.issueGuestCourseCertificate('curso-01', 'Pessoa Exemplo', 'guest', {}, true), /cadastrada|autenticada/);
  instance.dispose();
  const source = fs.readFileSync(path.join(__dirname, '..', 'integrada/euplus-course-client.js'), 'utf8');
  assert.match(source, /certificateEnabled !== true/);
  assert.doesNotMatch(source, /saveCourseProgress\(courseId, clean\).*issueCourseCertificate/);
  assert.doesNotMatch(source, /issueGuestCourseCertificate[\s\S]*transport\.request\(API_ROUTE_BY_METHOD\.issueGuestCourseCertificate/);
  assert.match(source, /Object\.assign\(coursePayload\(courseId\), \{ printedName: fullName \}\)/);
  assert.doesNotMatch(source, /Object\.assign\(coursePayload\(courseId\), \{ printedName: fullName, certificateConsent: true \}\)/);
});
