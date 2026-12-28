(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusCourseSyncProgress = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FRONTS = new Set(['empreender', 'negocio', 'gestor', 'vida', 'missao']);
  const BOOK_MIN_CHARS = 80;
  const ASSESSMENT_MIN_CHARS = 150;
  const ASSESSMENT_JUSTIFICATION_MIN_CHARS = 80;
  const ASSESSMENT_PASS_PERCENT = 70;

  function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  function hasMinimumText(value, minimum) { return typeof value === 'string' && value.trim().length >= minimum; }
  function courseProgress(course, state) {
    const safeCourse = object(course); const safeState = object(state);
    const modules = Array.isArray(safeCourse.modules) ? safeCourse.modules : [];
    const courseId = safeCourse.course_id;
    const moduleState = safeState.modules && safeState.modules[courseId] || {};
    const books = safeState.books && safeState.books[courseId] || {};
    const savedAssessment = safeState.assessments && safeState.assessments[courseId] || {};
    const passedModules = modules.filter((m) => moduleState[String(m.number)] && moduleState[String(m.number)].passed === true).length;
    const completedBooks = modules.filter((m) => hasMinimumText(books[String(m.number)], BOOK_MIN_CHARS)).length;
    const criteria = Array.isArray(safeCourse.final_assessment && safeCourse.final_assessment.rubric) ? safeCourse.final_assessment.rubric : [];
    const rubricPassed = criteria.length > 0
      && criteria.filter((_, i) => savedAssessment.rubric && savedAssessment.rubric[String(i)] === true).length / criteria.length * 100 >= ASSESSMENT_PASS_PERCENT;
    const assessment = savedAssessment.completed === true && hasMinimumText(savedAssessment.text, ASSESSMENT_MIN_CHARS)
      && hasMinimumText(savedAssessment.justification, ASSESSMENT_JUSTIFICATION_MIN_CHARS) && rubricPassed;
    const profileModules = modules.filter((m) => m && m.leadership_profile_tool);
    const profileTools = profileModules.filter((m) => moduleState[String(m.number)] && moduleState[String(m.number)].profile_complete === true).length;
    return {
      modules: passedModules, books: completedBooks, total: modules.length, assessment,
      profileTools, profileToolsTotal: profileModules.length,
      assessmentPercent: criteria.length ? Math.round(criteria.filter((_, i) => savedAssessment.rubric && savedAssessment.rubric[String(i)] === true).length / criteria.length * 100) : 0,
      complete: modules.length > 0 && assessment
    };
  }
  function deriveCourseMarkers(course, state, frontId) {
    const safeCourse = object(course); const safeState = object(state);
    const courseId = String(safeCourse.course_id || '').trim();
    const front = String(frontId || '').trim().toLowerCase();
    if (!courseId) throw new Error('course.course_id obrigatório.');
    if (!FRONTS.has(front)) throw new Error('Frente inválida.');
    const modules = Array.isArray(safeCourse.modules) ? safeCourse.modules : [];
    const localModules = safeState.modules && safeState.modules[courseId] || {};
    const localBooks = safeState.books && safeState.books[courseId] || {};
    const markers = { modulos: {}, books: {}, avaliacoes: {} };
    modules.forEach((module) => {
      const number = String(module && module.number != null ? module.number : '').trim();
      if (!/^\d+$/.test(number)) return;
      const saved = object(localModules[number]);
      const moduleComplete = saved.passed === true && (!module.leadership_profile_tool || saved.profile_complete === true);
      const bookComplete = hasMinimumText(localBooks[number], BOOK_MIN_CHARS);
      // Only true, requirement-backed flags are emitted; no text, answers or notes leave the SPA.
      if (moduleComplete) markers.modulos[number] = { concluido: true };
      if (bookComplete) markers.books[number] = { concluido: true };
    });
    const progress = courseProgress(safeCourse, safeState);
    if (progress.assessment) markers.avaliacoes['mini-prova'] = { concluida: true };
    if (front === 'gestor' && courseId === 'curso-06' && progress.profileTools === progress.profileToolsTotal) markers.gestorProfileComplete = true;
    return {
      frontId: front, courseId, modulos: markers.modulos, books: markers.books,
      avaliacoes: markers.avaliacoes, ...(markers.gestorProfileComplete ? { gestorProfileComplete: true } : {}),
      complete: progress.complete
    };
  }
  function whitelistProgress(progress) {
    const source = object(progress);
    function flags(value, key) {
      const out = {}; Object.keys(object(value)).forEach((id) => {
        const entry = object(value[id]);
        if (/^\d+$/.test(id) && entry[key] === true) out[String(Number(id))] = { [key]: true };
      }); return out;
    }
    const assessments = {}; Object.keys(object(source.avaliacoes)).forEach((id) => {
      if (id === 'mini-prova' && object(source.avaliacoes[id]).concluida === true) assessments[id] = { concluida: true };
    });
    const result = { modulos: flags(source.modulos, 'concluido'), books: flags(source.books, 'concluido'), avaliacoes: assessments };
    if (source.gestorProfileComplete === true) result.gestorProfileComplete = true;
    return result;
  }
  function mergeRemoteSummary(localMarkers, remote) {
    const local = whitelistProgress(localMarkers); const remoteSafe = object(remote);
    function summary(key) { const localMap = object(local[key]); const remoteMap = object(remoteSafe[key]); const out = {}; Object.keys(localMap).forEach((id) => { out[id] = Boolean(remoteMap[id] && remoteMap[id].concluido === localMap[id].concluido); }); return out; }
    return { modulos: summary('modulos'), books: summary('books'), avaliacoes: Object.keys(local.avaliacoes).reduce((o, id) => { o[id] = Boolean(remoteSafe.avaliacoes && remoteSafe.avaliacoes[id] && remoteSafe.avaliacoes[id].concluida === true); return o; }, {}), remoteReceived: true };
  }
  return { FRONTS: Array.from(FRONTS), BOOK_MIN_CHARS, ASSESSMENT_MIN_CHARS, ASSESSMENT_JUSTIFICATION_MIN_CHARS, hasMinimumText, courseProgress, deriveCourseMarkers, whitelistProgress, mergeRemoteSummary };
});
