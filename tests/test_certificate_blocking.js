const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const clientSource = fs.readFileSync(path.join(ROOT, 'integrada', 'euplus-course-client.js'), 'utf8');
const config = fs.readFileSync(path.join(ROOT, 'euplus-mf-config.js'), 'utf8');
const assessmentView = app.slice(app.indexOf('function renderAssessment'), app.indexOf('function renderCertificate'));
const certificateView = app.slice(app.indexOf('function renderCertificate'), app.indexOf('function renderVolume'));

test('recusa: emissão continua fechada sem flag e o cliente rejeita antes de qualquer RPC', async () => {
  const client = require(path.join(ROOT, 'integrada', 'euplus-course-client.js'));
  const instance = client.createClient({ frontId: 'vida', enabled: true, bridgeUrl: 'https://bridge.example.test', bridgeOrigin: 'https://bridge.example.test', consent: true, sessionToken: 'session' });
  assert.equal(instance.isCertificateEnabled(), false);
  await assert.rejects(instance.issueCourseCertificate('curso-01', 'Pessoa Exemplo', true, { score: 100 }), /indisponível|ativação/);
  instance.dispose();
});

test('certificado nunca inicia nem submete a avaliação e não usa conclusão local como prova', () => {
  assert.doesNotMatch(certificateView, /startFinalAssessment\s*\(/);
  assert.doesNotMatch(certificateView, /submitFinalAssessment\s*\(/);
  assert.match(certificateView, /getCourseCertificationStatus/);
  assert.match(certificateView, /Nenhuma escolha é persistida localmente ou tratada como sucesso/);
  assert.match(certificateView, /nenhum certificado, código, registro permanente ou dado público será criado/i);
  assert.match(certificateView, /A prova oficial, persistência independente dos consentimentos nem status de certificação/);
});

test('avaliação oficial tem botões explícitos, token apenas em memória e payload V23', () => {
  assert.match(assessmentView, /Iniciar avaliação oficial/);
  assert.match(assessmentView, /Enviar avaliação oficial/);
  assert.match(assessmentView, /startFinalAssessment\(course\.course_id\)/);
  assert.match(assessmentView, /submitFinalAssessment\(token, \{ text: answer, justification, rubricSelections: rubricPayload \}, course\.course_id\)/);
  assert.doesNotMatch(assessmentView, /\{ answer, justification, rubric:/);
  assert.match(assessmentView, /result\.passed === true && Number\(result\.score\) >= EUPlusProgress\.ASSESSMENT_PASS_PERCENT/);
  assert.doesNotMatch(assessmentView, /attemptToken.*textContent/);
});

test('consentimentos são separados, obrigatórios para emissão e começam desmarcados', () => {
  assert.match(certificateView, /issueConsent\.checked = false/);
  assert.match(certificateView, /publicConsent\.checked = false/);
  assert.match(certificateView, /não autoriza exibição pública/);
  assert.match(certificateView, /exibição pública opcional/);
  assert.match(certificateView, /Aceito expressamente os Termos do certificado/);
  assert.doesNotMatch(certificateView, /publicConsent\.checked\s*&&\s*issueConsent\.checked/);
});

test('status exige curso, consentimento de certificado e avaliação completa aprovada', () => {
  assert.match(certificateView, /result\.courseId === course\.course_id/);
  assert.match(certificateView, /result\.certificateConsent === true/);
  assert.match(certificateView, /finalAssessment\.submitted === true/);
  assert.match(certificateView, /finalAssessment\.complete === true/);
  assert.match(certificateView, /finalAssessment\.passed === true/);
  assert.match(certificateView, /typeof result\.finalAssessment\.score === 'number'/);
  assert.match(certificateView, /Number\.isFinite\(result\.finalAssessment\.score\)/);
  assert.match(certificateView, /result\.finalAssessment\.score >= EUPlusProgress\.ASSESSMENT_PASS_PERCENT/);
  assert.match(certificateView, /result\.finalAssessment\.score <= 100/);
  assert.match(certificateView, /displayRevocationToken/);
  assert.match(certificateView, /allowedKeys = new Set\(\['issued', 'replayed', 'printedName', 'verificationCode', 'issuedAt', 'displayRevocationToken', 'operationalLink'\]\)/);
});

test('wrappers V23 usam rotas confirmadas e a emissão continua sob a flag', () => {
  for (const route of ['mfSetCertificateConsent', 'mfSetCertificateDisplayConsent', 'mfGetCourseCertificationStatus', 'mfStartFinalAssessment', 'mfSubmitFinalAssessment']) assert.match(clientSource, new RegExp(route));
  assert.match(clientSource, /function getCourseCertificationStatus\(courseId\)/);
  assert.match(clientSource, /function startFinalAssessment\(courseId\)/);
  assert.match(clientSource, /function submitFinalAssessment\(attemptToken, data, courseId\)/);
  assert.match(clientSource, /source\.rubricSelections\.length !== 3/);
  assert.match(clientSource, /typeof selected !== 'boolean'/);
  assert.doesNotMatch(clientSource, /boolMap\(source\.rubricSelections/);
  assert.match(clientSource, /certificateEnabled !== true/);
});

test('flag existente permanece explicitamente desativada', () => {
  assert.match(config, /EUPlusMF_CERTIFICATE_ENABLED = false/);
  assert.doesNotMatch(config, /EUPlusMF_CERTIFICATE_ENABLED = true/);
});
