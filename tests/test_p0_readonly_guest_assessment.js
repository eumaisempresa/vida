const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const assessment = source.slice(source.indexOf('function renderAssessment'), source.indexOf('const CERTIFICATE_VALIDATION_URL'));

test('Vida faz disponibilidade read-only sem sessão e só carrega conteúdo após sessão', () => {
  assert.match(assessment, /getFinalAvailabilityReadOnly\(course\.course_id\)/);
  assert.ok(assessment.indexOf('getFinalAvailabilityReadOnly(course.course_id)') < assessment.indexOf('getFinalAssessment(course.course_id)'));
  assert.match(assessment, /if \(!client\.getSessionToken\?\.\(\)\) throw new Error\('Disponibilidade confirmada/);
});
