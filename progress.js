(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusProgress = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BOOK_MIN_CHARS = 80;
  const ASSESSMENT_MIN_CHARS = 150;
  const ASSESSMENT_JUSTIFICATION_MIN_CHARS = 80;
  const ASSESSMENT_PASS_PERCENT = 70;

  function hasMinimumText(value, minimum) {
    return typeof value === 'string' && value.trim().length >= minimum;
  }

  function shuffleOptionOrder(length, random = Math.random) {
    const order = Array.from({ length: Math.max(0, Number(length) || 0) }, (_, index) => index);
    for (let index = order.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [order[index], order[swapIndex]] = [order[swapIndex], order[index]];
    }
    return order;
  }

  function isValidOptionOrder(order, length) {
    return Array.isArray(order) && order.length === length && new Set(order).size === length
      && order.every((item) => Number.isInteger(item) && item >= 0 && item < length);
  }

  function shuffleQuizOptions(options, random = Math.random) {
    return shuffleOptionOrder(Array.isArray(options) ? options.length : 0, random)
      .map((originalIndex) => ({ text: options[originalIndex], originalIndex }));
  }

  // Preserve the selected option and display order when editorial fixes reorder a quiz.
  function migrateQuizState(state, mappings, targetRevision = 2) {
    if ((state.quizRevision || 0) >= targetRevision) return state;
    const modules = { ...(state.modules || {}) };
    for (const [courseId, courseMap] of Object.entries(mappings)) {
      if (!modules[courseId]) continue;
      modules[courseId] = { ...modules[courseId] };
      for (const [number, mapping] of Object.entries(courseMap)) {
        const saved = modules[courseId][number];
        if (!saved || !isValidOptionOrder(mapping, 4)) continue;
        const migrated = { ...saved };
        if (Number.isInteger(Number(saved.selected)) && saved.selected !== null && saved.selected !== undefined && Number(saved.selected) >= 0 && Number(saved.selected) < 4) {
          migrated.selected = mapping[Number(saved.selected)];
        }
        if (isValidOptionOrder(saved.order, 4)) migrated.order = saved.order.map((index) => mapping[index]);
        modules[courseId][number] = migrated;
      }
    }
    return { ...state, modules, quizRevision: targetRevision };
  }

  function courseProgress(course, state = {}) {
    const modules = Array.isArray(course.modules) ? course.modules : [];
    const courseId = course.course_id;
    const passedModules = modules.filter((module) => state.modules?.[courseId]?.[String(module.number)]?.passed === true).length;
    const savedBookAnswers = state.books?.[courseId];
    const bookAnswers = savedBookAnswers && typeof savedBookAnswers === 'object' ? savedBookAnswers : {};
    const completedBooks = modules.filter((module) => hasMinimumText(bookAnswers[String(module.number)], BOOK_MIN_CHARS)).length;
    const savedAssessment = state.assessments?.[courseId] || {};
    const criteria = Array.isArray(course.final_assessment?.rubric) ? course.final_assessment.rubric : [];
    const rubricPassed = criteria.length > 0
      && criteria.filter((_, index) => savedAssessment.rubric?.[String(index)] === true).length / criteria.length * 100 >= ASSESSMENT_PASS_PERCENT;
    const assessment = savedAssessment.completed === true
      && hasMinimumText(savedAssessment.text, ASSESSMENT_MIN_CHARS)
      && hasMinimumText(savedAssessment.justification, ASSESSMENT_JUSTIFICATION_MIN_CHARS)
      && rubricPassed;
    return {
      modules: passedModules,
      books: completedBooks,
      total: modules.length,
      assessment,
      assessmentPercent: criteria.length ? Math.round(criteria.filter((_, index) => savedAssessment.rubric?.[String(index)] === true).length / criteria.length * 100) : 0,
      complete: modules.length > 0 && assessment,
    };
  }

  return {
    BOOK_MIN_CHARS,
    ASSESSMENT_MIN_CHARS,
    ASSESSMENT_JUSTIFICATION_MIN_CHARS,
    ASSESSMENT_PASS_PERCENT,
    MIN_BOOK_CHARS: BOOK_MIN_CHARS,
    MIN_ASSESSMENT_CHARS: ASSESSMENT_MIN_CHARS,
    hasMinimumText,
    shuffleOptionOrder,
    isValidOptionOrder,
    shuffleQuizOptions,
    migrateQuizState,
    courseProgress,
  };
});
