const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BOOK_MIN_CHARS,
  ASSESSMENT_MIN_CHARS,
  ASSESSMENT_JUSTIFICATION_MIN_CHARS,
  shuffleOptionOrder,
  shuffleQuizOptions,
  isValidOptionOrder,
  migrateQuizState,
  courseProgress,
  ASSESSMENT_PASS_PERCENT,
} = require('../progress.js');

const course = {
  course_id: 'curso-01',
  modules: Array.from({ length: 7 }, (_, index) => ({ number: index + 1 })),
  final_assessment: { rubric: ['Critério 1', 'Critério 2', 'Critério 3'] },
};

function fullState() {
  return {
    modules: { 'curso-01': Object.fromEntries(Array.from({ length: 7 }, (_, index) => [String(index + 1), { passed: true }])) },
    books: { 'curso-01': Object.fromEntries(Array.from({ length: 7 }, (_, index) => [String(index + 1), 'x'.repeat(BOOK_MIN_CHARS)])) },
    assessments: { 'curso-01': {
      text: 'x'.repeat(ASSESSMENT_MIN_CHARS),
      justification: 'x'.repeat(ASSESSMENT_JUSTIFICATION_MIN_CHARS),
      rubric: { '0': true, '1': true, '2': true },
      completed: true,
    } },
  };
}

test('certificado é liberado com avaliação final aprovada, sem exigir quizzes ou Books', () => {
  const result = courseProgress(course, fullState());
  assert.deepEqual(result, { modules: 7, books: 7, total: 7, assessment: true, assessmentPercent: 100, complete: true });
});

test('resposta do Book abaixo do mínimo não impede conclusão nem apaga o texto', () => {
  const state = fullState();
  state.books['curso-01']['4'] = 'x'.repeat(BOOK_MIN_CHARS - 1);
  const result = courseProgress(course, state);
  assert.equal(result.books, 6);
  assert.equal(result.complete, true);
  assert.equal(state.books['curso-01']['4'].length, BOOK_MIN_CHARS - 1);
});

test('mini-prova abaixo do mínimo impede conclusão mesmo com critérios marcados', () => {
  const state = fullState();
  state.assessments['curso-01'].text = 'x'.repeat(ASSESSMENT_MIN_CHARS - 1);
  assert.equal(courseProgress(course, state).assessment, false);
  assert.equal(courseProgress(course, state).complete, false);
});

test('justificativa abaixo do mínimo impede concluir a mini-prova', () => {
  const state = fullState();
  state.assessments['curso-01'].justification = 'x'.repeat(ASSESSMENT_JUSTIFICATION_MIN_CHARS - 1);
  assert.equal(courseProgress(course, state).assessment, false);
  assert.equal(courseProgress(course, state).complete, false);
});

test('entrega e justificativa escritas com tamanho mínimo permitem conclusão', () => {
  const state = fullState();
  assert.equal(state.assessments['curso-01'].justification.length, ASSESSMENT_JUSTIFICATION_MIN_CHARS);
  assert.equal(courseProgress(course, state).complete, true);
});

test('um teste pendente não impede a conclusão', () => {
  const state = fullState();
  state.modules['curso-01']['7'].passed = false;
  assert.equal(courseProgress(course, state).complete, true);
});

test('a avaliação final exige pelo menos 70 por cento dos critérios', () => {
  const tenCriteriaCourse = { ...course, final_assessment: { rubric: Array.from({ length: 10 }, (_, index) => `Critério ${index + 1}`) } };
  const state = fullState();
  state.assessments['curso-01'].rubric = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [String(index), index < 6]));
  assert.equal(ASSESSMENT_PASS_PERCENT, 70);
  assert.equal(courseProgress(tenCriteriaCourse, state).assessment, false);
  for (let index = 0; index < 7; index += 1) state.assessments['curso-01'].rubric[String(index)] = true;
  assert.equal(courseProgress(tenCriteriaCourse, state).assessment, true);
  assert.equal(courseProgress(tenCriteriaCourse, state).complete, true);
});

test('rubrica incompleta impede a mini-prova concluída', () => {
  const state = fullState();
  state.assessments['curso-01'].rubric['1'] = false;
  assert.equal(courseProgress(course, state).assessment, false);
});

test('dados antigos são preservados, mas não contam sem evidência mínima', () => {
  const state = fullState();
  state.assessments['curso-01'] = { completed: true, text: 'rascunho antigo' };
  assert.equal(courseProgress(course, state).assessment, false);
  assert.equal(state.assessments['curso-01'].text, 'rascunho antigo');
});

test('embaralhamento produz uma permutação válida', () => {
  const order = shuffleOptionOrder(4, () => 0);
  assert.deepEqual(order, [1, 2, 3, 0]);
  assert.equal(isValidOptionOrder(order, 4), true);
  assert.equal(isValidOptionOrder([0, 0, 2, 3], 4), false);
});

test('embaralhamento mantém cada alternativa associada ao seu índice original', () => {
  const original = ['A', 'B', 'C', 'D'];
  const shuffled = shuffleQuizOptions(original, () => 0);
  assert.deepEqual(shuffled, [
    { text: 'B', originalIndex: 1 },
    { text: 'C', originalIndex: 2 },
    { text: 'D', originalIndex: 3 },
    { text: 'A', originalIndex: 0 },
  ]);
});

test('migração mantém seleção, ordem visual, conclusão e dados dos Books', () => {
  const state = fullState();
  state.modules['curso-01']['4'] = { selected: 0, order: [0, 2, 3, 1], passed: true };
  const migrated = migrateQuizState(state, { 'curso-01': { '4': [3, 0, 1, 2] } });
  assert.deepEqual(migrated.modules['curso-01']['4'], { selected: 3, order: [3, 1, 2, 0], passed: true });
  assert.equal(migrated.books['curso-01']['4'], state.books['curso-01']['4']);
  assert.equal(courseProgress(course, migrated).complete, true);
  assert.equal(migrated.quizRevision, 2);
  assert.equal(migrateQuizState(migrated, { 'curso-01': { '4': [3, 0, 1, 2] } }), migrated);
});
