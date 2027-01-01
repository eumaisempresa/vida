const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const sync = fs.readFileSync(path.join(root, 'integrada', 'euplus-sync-ui.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'integrada', 'euplus-sync-ui.css'), 'utf8');

const assessment = app.slice(app.indexOf('function renderAssessment'), app.indexOf('function renderCertificate'));
const certificate = app.slice(app.indexOf('function renderCertificate'), app.indexOf('function renderVolume'));

test('prova oficial permanece fail-closed até disponibilidade e tentativa confirmadas', () => {
  assert.match(assessment, /Consultando disponibilidade da prova oficial/);
  assert.match(assessment, /getFinalAvailabilityReadOnly\(course\.course_id\)/);
  assert.match(assessment, /availabilityState !== 'available'/);
  assert.match(assessment, /attemptToken && attemptSessionToken === client\.getSessionToken\(\)/);
  assert.match(assessment, /submitted \|\| !sessionIsValid \|\| !officialAnswersAreComplete\(\)/);
  assert.match(assessment, /Exercício de estudo registrado localmente/);
  assert.doesNotMatch(assessment, /headingTitle = el\('h1', '', course\.final_assessment\.title\)/);
});

test('emissão exige sessão, consentimento de emissão, nome completo e prova oficial aprovada', () => {
  assert.match(certificate, /issueConsent\.checked = false/);
  assert.match(certificate, /publicConsent\.checked = false/);
  assert.match(certificate, /split\(\/\\s\+\/\)\.filter\(Boolean\)\.length < 2/);
  assert.match(certificate, /officialAssessmentPassed/);
  assert.match(certificate, /result\.finalAssessment\.score >= EUPlusProgress\.ASSESSMENT_PASS_PERCENT/);
  assert.match(certificate, /Books, quizzes e atividades permanecem abertos e opcionais/);
  assert.match(certificate, /Emissão indisponível: o serviço de certificação não está conectado/);
});

test('cadastro expõe termos e privacidade, condiciona código ao e-mail e separa etapas', () => {
  assert.match(sync, /Ler os Termos/);
  assert.match(sync, /ails\.eumaisempresa\.com\.br\/privacidade/);
  assert.match(sync, /data-action="request-registration" disabled/);
  assert.match(sync, /registrationRequested/);
  assert.match(sync, /Solicite um novo código para o mesmo e-mail do cadastro/);
  assert.match(sync, /3\. Criar conta/);
  assert.match(sync, /Autorizar salvamento e sincronização do progresso \(opcional\)/);
  assert.match(sync, /Autorizar exibição pública do certificado \(opcional e separado/);
  assert.match(css, /\.euplus-consent-check\s*\{[\s\S]*display: flex/);
});

test('contrato de ponte não ganha endpoints ou campos fora do V26 existente', () => {
  const client = fs.readFileSync(path.join(root, 'integrada', 'euplus-course-client.js'), 'utf8');
  assert.match(client, /mfGetFinalAvailabilityReadOnly/);
  assert.match(client, /mfStartFinalAssessment/);
  assert.match(client, /mfSubmitFinalAssessment/);
  assert.doesNotMatch(client, /mf[A-Za-z]+Priority0/);
});
