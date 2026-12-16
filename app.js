(() => {
  'use strict';

  const STORAGE_KEY = 'euplus.vida.progress.v1';
  const QUIZ_REORDER = {
    'curso-01': { '4': [3, 0, 1, 2], '7': [0, 2, 1, 3] },
    'curso-02': { '4': [1, 0, 2, 3] },
    'curso-03': { '5': [0, 1, 3, 2], '6': [0, 1, 3, 2] },
    'curso-04': { '2': [1, 0, 2, 3], '3': [1, 0, 2, 3], '5': [0, 3, 1, 2] },
    'curso-05': { '5': [1, 0, 2, 3], '6': [1, 0, 2, 3] },
    'curso-06': { '3': [3, 1, 2, 0], '4': [1, 0, 2, 3], '5': [0, 2, 1, 3] },
    'curso-07': { '1': [0, 2, 1, 3], '2': [0, 1, 3, 2], '3': [1, 2, 3, 0] },
    'curso-10': { '2': [0, 2, 1, 3], '3': [0, 1, 3, 2], '4': [1, 2, 3, 0] },
  };
  const MIN_BOOK_CHARS = EUPlusProgress.MIN_BOOK_CHARS;
  const MIN_ASSESSMENT_CHARS = EUPlusProgress.MIN_ASSESSMENT_CHARS;
  const app = document.getElementById('app');
  const saveStatus = document.getElementById('save-status');
  let courses = [];
  let accessMode = 'locked';
  let accountIdentity = null;
  let state = emptyState();

  const CONTRIBUTION_MESSAGE = 'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.';

  function emptyState() {
    return { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {}, quizRevision: 2 };
  }

  function persist(message) {
    if (typeof recordCompletionDates === 'function') recordCompletionDates();
    if (accessMode === 'account') {
      // Progresso de conta só é persistido pelo servidor após consentimento e confirmação.
      // A chave histórica local não é associada a uma identidade verificada: não ler nem gravar nela.
      saveStatus.textContent = message || 'Andamento atualizado nesta sessão; aguardando confirmação da conta.';
    } else {
      saveStatus.textContent = accessMode === 'temporary' ? 'Andamento disponível apenas nesta sessão; cadastre-se para salvar na conta.' : 'Valide seu e-mail para acessar a trilha.';
    }
    dispatchLearningChange('persist');
  }


  const LEARNING_SECTIONS = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey'];

  function cloneLearningState(value) { return JSON.parse(JSON.stringify(value)); }
  function isLearningSection(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
  function validateLearningState(snapshot) {
    return snapshot !== null && typeof snapshot === 'object' && !Array.isArray(snapshot)
      && LEARNING_SECTIONS.every((section) => Object.prototype.hasOwnProperty.call(snapshot, section) && isLearningSection(snapshot[section]));
  }
  // Shared/legacy localStorage copies are never attributable to a verified identity.

  function dispatchLearningChange(source, requiresConsent = false) {
    window.dispatchEvent(new CustomEvent('euplus:learning-change', {
      detail: { source, requiresConsent }
    }));
  }

  function getLearningState() {
    const snapshot = {};
    LEARNING_SECTIONS.forEach((section) => { snapshot[section] = cloneLearningState(state[section] || {}); });
    return snapshot;
  }

  function replaceLearningState(snapshot, isCurrent) {
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    if (!validateLearningState(snapshot)) return false;
    let nextState;
    try {
      nextState = { ...emptyState(), ...cloneLearningState(snapshot) };
    } catch (error) {
      saveStatus.textContent = 'O navegador não conseguiu restaurar os dados. O estado atual foi preservado.';
      return false;
    }
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    state = nextState;
    render();
    return true;
  }

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function link(label, href, className = 'button button-secondary') {
    const a = el('a', className, label);
    a.href = href;
    return a;
  }

  function actionButton(label, className, callback) {
    const button = el('button', className, label);
    button.type = 'button';
    button.addEventListener('click', callback);
    return button;
  }

  function contributionInvitation() {
    const section = el('section', 'contribution-panel no-print');
    section.setAttribute('aria-label', 'Contribuição voluntária e compartilhamento');
    section.appendChild(el('p', 'contribution-message', CONTRIBUTION_MESSAGE));
    const actions = el('div', 'contribution-actions');
    const contribute = actionButton('Contribuição voluntária', 'button button-primary', () => {});
    contribute.disabled = true;
    const note = el('p', 'contribution-link-note', 'Link de contribuição voluntária ainda não informado; contribuir é opcional.');
    note.id = 'contribution-link-note';
    contribute.setAttribute('aria-describedby', note.id);
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    const share = actionButton('Compartilhar esta trilha', 'button button-primary', async () => {
      const url = `${window.location.origin}${window.location.pathname}`;
      try {
        if (window.navigator.share) {
          await window.navigator.share({ title: document.title, text: CONTRIBUTION_MESSAGE, url });
          status.textContent = 'Obrigado por compartilhar as trilhas EU+.';
          return;
        }
        if (window.navigator.clipboard?.writeText) {
          await window.navigator.clipboard.writeText(url);
          status.textContent = 'Link da trilha copiado; compartilhe com quem possa se interessar.';
          return;
        }
        window.prompt('Copie o link da trilha para compartilhar:', url);
        status.textContent = 'Link da trilha pronto para copiar.';
      } catch (error) {
        status.textContent = error?.name === 'AbortError' ? 'Compartilhamento cancelado.' : 'Não foi possível compartilhar agora. Tente copiar o endereço da página.';
      }
    });
    actions.append(contribute, share);
    section.append(actions, note, status);
    return section;
  }

  function sectionHeading(eyebrow, title, copy) {
    const header = el('div', 'section-head');
    const lead = document.createElement('div');
    lead.append(el('p', 'eyebrow', eyebrow), el('h2', '', title));
    header.appendChild(lead);
    if (copy) header.appendChild(el('p', '', copy));
    return header;
  }

  function courseById(id) {
    return courses.find((course) => course.course_id === id);
  }

  function moduleState(courseId, moduleNumber) {
    return state.modules[courseId]?.[String(moduleNumber)] || {};
  }

  function ensureObject(parent, key, childKey) {
    if (!parent[key] || typeof parent[key] !== 'object') parent[key] = {};
    if (childKey && (!parent[key][childKey] || typeof parent[key][childKey] !== 'object')) parent[key][childKey] = {};
    return childKey ? parent[key][childKey] : parent[key];
  }

  function bookValue(courseId, moduleNumber) {
    return state.books[courseId]?.[String(moduleNumber)] || '';
  }

  function courseProgress(course) {
    return EUPlusProgress.courseProgress(course, state);
  }

  function recordCompletionDates() {
    if (!courses.length) return;
    const certificates = ensureObject(state, 'certificates');
    courses.forEach((course) => {
      if (courseProgress(course).complete && !certificates[course.course_id]?.completedAt) {
        certificates[course.course_id] = { ...certificates[course.course_id], completedAt: new Date().toISOString() };
      }
    });
  }

  function hasLearnerProgress() {
    return ['modules', 'books', 'assessments'].some((key) => Object.values(state[key] || {}).some((entry) => {
      if (typeof entry === 'string') return entry.trim().length > 0;
      return entry && typeof entry === 'object' && Object.keys(entry).length > 0;
    }));
  }

  function nextPendingStep() {
    if (!hasLearnerProgress()) return null;
    for (const course of courses) {
      const progress = courseProgress(course);
      if (progress.complete) continue;
      for (const module of course.modules) {
        const passed = moduleState(course.course_id, module.number).passed === true;
        const bookComplete = EUPlusProgress.hasMinimumText(bookValue(course.course_id, module.number), MIN_BOOK_CHARS);
        if (!passed || !bookComplete) {
          return { href: `#curso/${course.course_id}/modulo/${module.number}`, title: `${course.title} · módulo ${module.number}` };
        }
      }
      if (!progress.assessment) return { href: `#prova/${course.course_id}`, title: `${course.title} · mini-prova` };
    }
    return { href: '#volume', title: 'volume final da trilha' };
  }

  function progressBar(value, label) {
    const wrapper = el('div', 'progress-wrap');
    const track = el('div', 'progress-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(value));
    const fill = el('div', 'progress-fill');
    fill.style.width = `${value}%`;
    track.appendChild(fill);
    wrapper.appendChild(track);
    return wrapper;
  }

  function setMain(content) {
    app.replaceChildren(content);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    app.focus({ preventScroll: true });
  }

  function renderHome() {
    const page = document.createElement('div');
    const hero = el('section', 'hero');
    const inner = el('div', 'hero-inner');
    const heroCopy = document.createElement('div');
    heroCopy.append(
      el('p', 'eyebrow', 'EU+ VIDA · CLAREZA · ORGANIZAÇÃO PESSOAL'),
      el('h1', '', 'Mais clareza. Mais espaço. Mais vida.'),
      el('p', 'hero-intro', 'Uma trilha prática para ampliar clareza pessoal, organizar compromissos, desenvolver recursos e construir rotinas sustentáveis. Observe sua realidade, faça escolhas coerentes, cuide da atenção e revise seus próximos passos no seu próprio ritmo.'),
    );
    const actions = el('div', 'hero-actions');
    const continueStep = nextPendingStep();
    if (continueStep) {
      actions.append(link('Continuar de onde parei →', continueStep.href, 'button button-primary'));
      actions.appendChild(el('span', 'progress-label continue-hint', `Próxima etapa: ${continueStep.title}`));
    }
    actions.append(link('Começar pelo Curso 1 →', `#curso/${courses[0].course_id}`, continueStep ? 'button button-dark' : 'button button-primary'), actionButton('Ver os 10 cursos', 'button button-dark', () => document.getElementById('lista-cursos')?.scrollIntoView({ behavior: 'smooth' })));
    heroCopy.appendChild(actions);
    const totalPassed = courses.reduce((sum, course) => sum + courseProgress(course).modules, 0);
    const totalModules = courses.reduce((sum, course) => sum + course.modules.length, 0);
    const finishedCourses = courses.filter((course) => courseProgress(course).complete).length;
    const stat = el('aside', 'hero-stat');
    stat.setAttribute('aria-label', 'Resumo da jornada');
    stat.append(el('strong', '', '10'), el('span', '', 'cursos para cultivar clareza pessoal, desenvolvimento e rotinas sustentáveis'), el('small', '', `${finishedCourses} de 10 cursos com requisitos do certificado concluídos · ${totalPassed} de ${totalModules} testes aprovados`));
    inner.append(heroCopy, stat);
    hero.appendChild(inner);
    page.appendChild(hero);

    const summary = el('section', 'overview-panel');
    const overviewTop = el('div', 'overview-top');
    const totalText = el('strong', '', `${totalPassed} de ${totalModules} testes de módulo aprovados`);
    const percent = totalModules ? Math.round((totalPassed / totalModules) * 100) : 0;
    overviewTop.append(totalText, el('span', '', `${percent}% da trilha`));
    summary.append(overviewTop, progressBar(percent, 'Progresso total dos testes de módulo'), el('p', 'progress-label', 'Cada curso também inclui uma mini-prova aplicada e um certificado próprio.'));
    page.appendChild(summary);

    const content = el('div', 'content-wrap');
    content.id = 'lista-cursos';
    content.appendChild(sectionHeading('O PERCURSO', 'Do autoconhecimento à continuidade pessoal', 'A trilha percorre autoconhecimento, valores, visão de vida, organização pessoal, atenção, hábitos, comunicação, aprendizagem, cuidado responsável e transições. Siga a sequência ou abra o tema que mais ajuda sua vida cotidiana agora.'));
    const grid = el('div', 'course-grid');
    courses.forEach((course, index) => {
      const progress = courseProgress(course);
      const card = el('article', 'course-card');
      const top = el('div', 'course-card-top');
      top.append(el('span', 'course-number', `CURSO ${String(index + 1).padStart(2, '0')} · ${course.modules.length} MÓDULOS`), el('span', 'pill', progress.complete ? 'Concluído' : `${progress.modules}/${progress.total} testes`));
      card.append(top, el('h3', '', course.title), el('p', '', course.summary));
      const mini = el('div', 'progress-mini');
      const activityStatus = progress.complete ? 'Todas as atividades concluídas · certificado liberado' : `${progress.books}/7 atividades do Book · mini-prova ${progress.assessment ? 'concluída' : 'pendente'}`;
      mini.append(progressBar(Math.round(progress.modules / progress.total * 100), `Progresso em ${course.title}`), el('p', 'progress-label', activityStatus));
      card.append(mini, link(progress.complete ? 'Revisar curso' : 'Abrir curso →', `#curso/${course.course_id}`, 'button button-secondary'));
      grid.appendChild(card);
    });
    content.appendChild(grid);

    const steps = el('section', 'learning-steps');
    [['01 · Observe','Reconheça seus papéis, valores e circunstâncias sem rótulos.'],['02 · Organize','Escolha compromissos, atenção e rotinas possíveis para seu contexto.'],['03 · Revise','Experimente, aprenda com evidências e ajuste seu próximo passo.']].forEach(([title, copy]) => {
      const card = el('article', 'step-card');
      card.append(el('strong', '', title), el('p', '', copy));
      steps.appendChild(card);
    });
    content.appendChild(steps);
    page.appendChild(content);
    setMain(page);
  }

  function renderCourse(course) {
    const progress = courseProgress(course);
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ VIDA · ${course.course_id.replace('curso-', 'CURSO ')}`), el('h1', '', course.title), el('p', '', course.summary), el('p', '', course.objective));
    const meta = el('div', 'course-meta');
    meta.append(el('span', 'pill', '7 módulos'), el('span', 'pill', '1 teste por módulo'), el('span', 'pill', 'Book preenchível'), el('span', 'pill', 'Mini-prova aplicada'));
    heading.appendChild(meta);
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('Abrir o Book do curso', `#book/${course.course_id}`), link(progress.complete ? 'Ver certificado' : 'Requisitos do certificado', `#certificado/${course.course_id}`), link('Voltar à trilha de formação', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const percent = Math.round(progress.modules / progress.total * 100);
    const summary = el('section', 'panel');
    summary.append(el('div', 'overview-top'), progressBar(percent, `Progresso em ${course.title}`), el('p', 'progress-label', `${progress.modules} de 7 testes aprovados · ${progress.books} de 7 atividades do Book preenchidas · mini-prova ${progress.assessment ? 'concluída' : 'pendente'}`));
    wrap.appendChild(summary);
    wrap.appendChild(sectionHeading('SETE PASSOS', 'Escolha um módulo e aplique à sua vida', 'Leia a microaula, experimente a atividade e responda ao teste. Suas anotações ficam no Book deste curso.'));
    const list = el('div', 'module-list');
    course.modules.forEach((module) => {
      const passed = moduleState(course.course_id, module.number).passed;
      const card = el('article', `module-card${passed ? ' is-done' : ''}`);
      card.append(el('span', 'module-index', passed ? '✓' : String(module.number)));
      const info = document.createElement('div');
      info.append(el('h3', '', module.title), el('p', '', module.outcome));
      card.append(info, link(passed ? 'Revisar módulo' : 'Abrir módulo →', `#curso/${course.course_id}/modulo/${module.number}`, 'button button-secondary'));
      list.appendChild(card);
    });
    wrap.appendChild(list);
    const assessment = el('section', 'assessment-card');
    assessment.append(el('p', 'eyebrow', 'FECHAMENTO DO CURSO'), el('h2', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', 'A mini-prova integra os aprendizados à sua vida cotidiana: registre uma decisão, prática ou plano pessoal e revise-o pelos critérios apresentados.'));
    assessment.appendChild(link(progress.assessment ? 'Revisar mini-prova' : 'Fazer mini-prova aplicada →', `#prova/${course.course_id}`, 'button button-secondary'));
    wrap.appendChild(assessment);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderModule(course, module) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `${course.title} · MÓDULO ${module.number} DE 7`), el('h1', '', module.title), el('p', '', module.outcome));
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap');
    const layout = el('div', 'module-layout');
    const main = el('article', 'panel lesson-copy');
    main.append(el('p', 'eyebrow', 'MICROAULA'), el('h2', '', 'Uma prática para observar na vida cotidiana'));
    module.lesson.split(/\n\s*\n/).filter(Boolean).forEach((paragraph) => main.appendChild(el('p', '', paragraph)));
    const activity = el('section', 'callout');
    activity.append(el('h3', '', 'Experimente agora'), el('p', '', module.activity));
    main.appendChild(activity);
    if (Array.isArray(module.references) && module.references.length) {
      const references = el('section', 'reference-panel');
      references.appendChild(el('h3', '', 'Fontes oficiais para consulta'));
      const referenceList = el('ul', 'reference-list');
      module.references.forEach((reference) => {
        try {
          const url = new URL(reference.url);
          if (url.protocol !== 'https:') return;
          const item = document.createElement('li');
          const anchor = el('a', 'reference-link', reference.label || url.hostname);
          anchor.href = url.href;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          item.appendChild(anchor);
          if (reference.description) item.appendChild(el('p', 'field-help', reference.description));
          referenceList.appendChild(item);
        } catch (error) {
          return;
        }
      });
      if (referenceList.childElementCount) references.appendChild(referenceList);
      if (referenceList.childElementCount) main.appendChild(references);
    }
    const bookLabel = el('label', 'field-label', 'Registre no Book deste curso');
    const bookHelp = el('p', 'field-help', `No acesso temporário, a resposta fica só nesta sessão; para retomar depois, crie uma conta e aceite salvar o progresso. Para contar como atividade concluída, registre ao menos ${MIN_BOOK_CHARS} caracteres; você pode editar depois e imprimir ou salvar o Book em PDF.`);
    const bookArea = el('textarea', 'text-area');
    bookArea.id = 'book-answer';
    bookArea.value = bookValue(course.course_id, module.number);
    bookArea.minLength = MIN_BOOK_CHARS;
    bookLabel.htmlFor = bookArea.id;
    const bookCount = el('p', 'char-count');
    bookCount.setAttribute('role', 'status');
    bookCount.setAttribute('aria-live', 'polite');
    const updateBookCount = () => {
      const length = bookArea.value.trim().length;
      bookCount.textContent = `${length} de ${MIN_BOOK_CHARS} caracteres mínimos`;
      bookCount.className = length >= MIN_BOOK_CHARS ? 'char-count is-valid' : 'char-count';
    };
    updateBookCount();
    main.append(bookLabel, el('p', 'book-prompt', module.book_prompt), bookArea, bookCount, bookHelp);
    bookArea.addEventListener('input', () => {
      const book = ensureObject(state, 'books');
      ensureObject(book, course.course_id)[String(module.number)] = bookArea.value;
      updateBookCount();
      persist();
    });

    const side = el('aside', 'panel');
    side.append(el('p', 'eyebrow', 'TESTE DO MÓDULO'), el('h2', '', 'Confira seu entendimento'));
    const form = document.createElement('form');
    const quizId = `quiz-${course.course_id}-${module.number}`;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'quiz-options';
    const legend = el('legend', '', module.quiz.question);
    fieldset.appendChild(legend);
    const saved = moduleState(course.course_id, module.number);
    const hasPriorAnswer = saved.selected !== undefined && saved.selected !== null;
    const quizOrder = EUPlusProgress.isValidOptionOrder(saved.order, module.quiz.options.length)
      ? saved.order
      : (hasPriorAnswer || saved.passed ? module.quiz.options.map((_, index) => index) : EUPlusProgress.shuffleOptionOrder(module.quiz.options.length));
    quizOrder.forEach((optionIndex) => {
      const option = module.quiz.options[optionIndex];
      const label = el('label', 'quiz-option');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = quizId;
      input.value = String(optionIndex);
      input.checked = Number(saved.selected) === optionIndex;
      label.append(input, el('span', '', option));
      fieldset.appendChild(label);
    });
    const feedback = el('p', 'status-line');
    feedback.setAttribute('role', 'status');
    const priorFeedback = () => {
      if (saved.passed) return;
      if (saved.selected !== undefined && saved.selected !== null) {
        feedback.className = 'feedback error';
        feedback.textContent = `Resposta registrada. ${module.quiz.explanation} Revise a microaula e tente novamente.`;
      }
    };
    priorFeedback();
    form.append(fieldset, actionButton('Conferir resposta', 'button', () => {}), feedback);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const checked = form.querySelector('input[type="radio"]:checked');
      if (!checked) {
        feedback.className = 'status-line';
        feedback.textContent = 'Escolha uma opção para conferir.';
        return;
      }
      const selected = Number(checked.value);
      const progress = ensureObject(state, 'modules');
      const courseModules = ensureObject(progress, course.course_id);
      const old = courseModules[String(module.number)] || {};
      const correct = selected === module.quiz.answer_index;
      courseModules[String(module.number)] = { ...old, order: quizOrder, selected, passed: old.passed === true || correct };
      const passed = courseModules[String(module.number)].passed;
      persist(correct ? 'Teste aprovado e progresso atualizado neste navegador.' : 'Resposta registrada. Revise e tente novamente.');
      feedback.className = correct ? 'feedback' : 'feedback error';
      feedback.textContent = correct ? `Resposta adequada. ${module.quiz.explanation}` : `Ainda não. ${module.quiz.explanation} Revise a microaula e tente outra opção.`;
      const index = side.querySelector('.module-status');
      if (index) index.textContent = passed ? 'Módulo concluído' : 'Teste pendente';
      if (correct) checked.focus();
    });
    const submit = form.querySelector('button');
    submit.type = 'submit';
    side.appendChild(form);
    const moduleStatus = el('p', 'module-status status-line', saved.passed ? 'Módulo concluído' : 'Teste pendente');
    side.appendChild(moduleStatus);
    layout.append(main, side);
    wrap.appendChild(layout);

    const nav = el('div', 'actions-row no-print');
    const prev = course.modules.find((item) => item.number === module.number - 1);
    const next = course.modules.find((item) => item.number === module.number + 1);
    if (prev) nav.appendChild(link('← Módulo anterior', `#curso/${course.course_id}/modulo/${prev.number}`));
    if (next) nav.appendChild(link('Próximo módulo →', `#curso/${course.course_id}/modulo/${next.number}`));
    else nav.appendChild(link('Mini-prova aplicada →', `#prova/${course.course_id}`));
    wrap.appendChild(nav);
    page.appendChild(wrap);
    setMain(page);
  }

  function profileField(labelText, key, placeholder = '') {
    const label = el('label', 'field-label', labelText);
    const input = el('input', 'text-input');
    input.type = 'text';
    input.value = state.profile[key] || '';
    input.placeholder = placeholder;
    input.addEventListener('input', () => {
      state.profile[key] = input.value;
      persist();
    });
    label.htmlFor = `profile-${key}`;
    input.id = `profile-${key}`;
    const group = document.createElement('div');
    group.append(label, input);
    return group;
  }

  function textAreaField(labelText, value, placeholder, onInput, id, minimum = 0) {
    const group = document.createElement('div');
    const label = el('label', 'field-label', labelText);
    const area = el('textarea', 'text-area');
    area.id = id;
    area.value = value || '';
    if (placeholder) area.placeholder = placeholder;
    if (minimum > 0) area.minLength = minimum;
    label.htmlFor = id;
    if (minimum > 0) {
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${minimum} caracteres mínimos`;
        count.className = length >= minimum ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => { updateCount(); onInput(area.value); });
      group.append(label, area, count, el('p', 'field-help', `Registre uma resposta própria com pelo menos ${minimum} caracteres para concluir esta atividade.`));
    } else {
      area.addEventListener('input', () => onInput(area.value));
      group.append(label, area);
    }
    return group;
  }

  function renderBook(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ VIDA · BOOK DO CURSO`), el('h1', '', course.title), el('p', '', 'Este caderno reúne suas respostas dos sete módulos. No acesso temporário, elas ficam só nesta sessão; com conta e consentimento, são salvas na conta. Você também pode imprimir ou salvar em PDF.'));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar em PDF', 'button button-primary', () => window.print()), link('Voltar ao curso', `#curso/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'CADERNO DE TRABALHO'), el('h2', '', `Book · ${course.title}`), el('p', '', 'Registre progressivamente suas observações, escolhas, práticas, limites e próximos passos, preservando evidências do que aprendeu e do que ainda deseja compreender.'));
    const coverGrid = el('div', 'book-cover-grid');
    const nameGroup = profileField('Nome (opcional)', 'name', 'Como gostaria de identificar este caderno');
    const projectGroup = profileField('Contexto pessoal (opcional)', 'context', 'Como identificar este caderno');
    coverGrid.append(nameGroup, projectGroup);
    cover.appendChild(coverGrid);
    wrap.appendChild(cover);
    course.modules.forEach((module) => {
      const section = el('section', 'book-module print-document');
      section.append(el('p', 'eyebrow', `MÓDULO ${String(module.number).padStart(2, '0')}`), el('h3', '', module.title), el('p', 'book-prompt', module.book_prompt));
      const label = el('label', 'field-label', 'Minha resposta / registro');
      const area = el('textarea', 'text-area');
      area.id = `book-${course.course_id}-${module.number}`;
      area.value = bookValue(course.course_id, module.number);
      area.minLength = MIN_BOOK_CHARS;
      label.htmlFor = area.id;
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${MIN_BOOK_CHARS} caracteres mínimos`;
        count.className = length >= MIN_BOOK_CHARS ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => {
        ensureObject(state, 'books', course.course_id)[String(module.number)] = area.value;
        updateCount();
        persist();
      });
      section.append(label, area, count, el('p', 'field-help', `A atividade conta como concluída a partir de ${MIN_BOOK_CHARS} caracteres.`));
      wrap.appendChild(section);
    });
    const closing = el('section', 'book-module print-document');
    closing.append(el('p', 'eyebrow', 'SÍNTESE DO CURSO'), el('h3', '', 'O que mudou no meu entendimento?'));
    closing.appendChild(textAreaField('O que aprendi, o que continua incerto e qual será meu próximo passo?', state.journey[course.course_id] || '', 'Registre sua síntese e uma ação que pretende experimentar.', (value) => { state.journey[course.course_id] = value; persist(); }, `journey-${course.course_id}`));
    wrap.appendChild(closing);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderAssessment(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ VIDA · MINI-PROVA APLICADA`), el('h1', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', `Entregável: ${course.final_assessment.deliverable}`));
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap narrow');
    const panel = el('section', 'assessment-card');
    panel.append(el('p', 'eyebrow', 'APLIQUE À SUA VIDA'), el('h2', '', 'Prepare uma entrega pequena e concreta'), el('p', '', 'Use uma situação real da sua vida cotidiana ou um caso de estudo que permita refletir com segurança. A mini-prova é uma atividade de aprendizagem e autoavaliação, não uma nota externa.'));
    const saved = state.assessments[course.course_id] || {};
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    let finish;
    const updateDraft = (field, value) => {
      const assessment = ensureObject(state, 'assessments');
      assessment[course.course_id] = { ...assessment[course.course_id], [field]: value, completed: false };
      persist();
      status.textContent = 'Mini-prova alterada. Revise a entrega, a justificativa e os critérios antes de concluir novamente.';
      if (finish) finish.textContent = 'Concluir mini-prova';
    };
    panel.appendChild(textAreaField('Sua entrega', saved.text || '', 'Descreva o artefato, a decisão, o teste ou o plano que produziu. Inclua contexto suficiente para você retomar depois.', (value) => {
      updateDraft('text', value);
    }, `assessment-${course.course_id}`, MIN_ASSESSMENT_CHARS));
    panel.appendChild(textAreaField('Justificativa: como evidências e critérios sustentam sua decisão?', saved.justification || '', 'Explique o que observou, o que ainda é incerto e por que escolheu esse próximo passo.', (value) => {
      updateDraft('justification', value);
    }, `assessment-justification-${course.course_id}`, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS));
    panel.appendChild(el('h3', '', 'Revise sua entrega'));
    panel.appendChild(el('p', '', 'Marque os critérios que sua entrega atende. Você pode voltar, editar e revisar a mini-prova.'));
    const rubric = el('div', 'rubric');
    course.final_assessment.rubric.forEach((criterion, index) => {
      const label = el('label', '');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(saved.rubric?.[String(index)]);
      input.addEventListener('change', () => {
        const assessment = ensureObject(state, 'assessments');
        if (!assessment[course.course_id]) assessment[course.course_id] = { text: '', rubric: {}, completed: false };
        if (!assessment[course.course_id].rubric) assessment[course.course_id].rubric = {};
        assessment[course.course_id].rubric[String(index)] = input.checked;
        assessment[course.course_id].completed = false;
        persist();
        status.textContent = 'Critérios alterados. Revise a entrega e conclua a mini-prova novamente.';
        if (finish) finish.textContent = 'Concluir mini-prova';
      });
      label.append(input, el('span', '', criterion));
      rubric.appendChild(label);
    });
    panel.appendChild(rubric);
    const assessmentComplete = courseProgress(course).assessment;
    status.textContent = assessmentComplete
      ? 'Mini-prova concluída com entrega, justificativa e critérios registrados.'
      : `Para concluir, escreva uma entrega com pelo menos ${MIN_ASSESSMENT_CHARS} caracteres, uma justificativa com ${EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS} caracteres e marque os critérios atendidos.`;
    finish = actionButton(assessmentComplete ? 'Atualizar conclusão' : 'Concluir mini-prova', 'button button-primary', () => {
      const text = panel.querySelector(`#assessment-${course.course_id}`).value.trim();
      const justification = panel.querySelector(`#assessment-justification-${course.course_id}`).value.trim();
      const checks = Array.from(rubric.querySelectorAll('input[type="checkbox"]'));
      if (!EUPlusProgress.hasMinimumText(text, MIN_ASSESSMENT_CHARS)) { status.textContent = `Escreva uma entrega própria com pelo menos ${MIN_ASSESSMENT_CHARS} caracteres.`; panel.querySelector(`#assessment-${course.course_id}`).focus(); return; }
      if (!EUPlusProgress.hasMinimumText(justification, EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS)) { status.textContent = `Escreva uma justificativa própria com pelo menos ${EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS} caracteres.`; panel.querySelector(`#assessment-justification-${course.course_id}`).focus(); return; }
      if (checks.some((input) => !input.checked)) { status.textContent = 'Revise os critérios e marque os que sua entrega atende antes de concluir.'; return; }
      const assessment = ensureObject(state, 'assessments');
      assessment[course.course_id] = { ...assessment[course.course_id], text, justification, completed: true };
      persist('Mini-prova concluída e salva neste navegador.');
      status.textContent = 'Mini-prova concluída com evidência escrita. Para liberar o certificado, aprove os sete testes e registre pelo menos 80 caracteres em cada atividade do Book.';
      renderAssessment(course);
    });
    panel.append(status, finish);
    const certificate = link('Ver requisitos do certificado →', `#certificado/${course.course_id}`, 'button button-secondary');
    const actionsRow = el('div', 'actions-row no-print');
    actionsRow.appendChild(certificate);
    panel.appendChild(actionsRow);
    if (courseProgress(course).assessment) {
      const invitation = contributionInvitation();
      panel.appendChild(invitation);
      const hideInvitation = () => {
        invitation.remove();
        panel.removeEventListener('input', hideInvitation);
        panel.removeEventListener('change', hideInvitation);
      };
      panel.addEventListener('input', hideInvitation);
      panel.addEventListener('change', hideInvitation);
    }
    wrap.appendChild(panel);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderCertificate(course) {
    const page = document.createElement('div');
    const wrap = el('div', 'certificate-wrap');
    const progress = courseProgress(course);
    const heading = el('div', 'no-print');
    heading.append(el('p', 'eyebrow', 'EU+ VIDA · RECONHECIMENTO'), el('h1', '', 'Certificado de Formação da Vida'), el('p', '', `Para preparar o registro de ${course.title}, aprove os sete testes, escreva ao menos ${MIN_BOOK_CHARS} caracteres em cada atividade do Book e conclua a mini-prova com entrega, justificativa e os três critérios marcados.`));
    const req = el('section', 'panel');
    req.append(el('h2', '', 'Requisitos'), el('p', '', `${progress.modules} de 7 testes de módulo aprovados.`), el('p', '', `${progress.books} de 7 registros do Book com pelo menos ${MIN_BOOK_CHARS} caracteres.`), el('p', '', `Mini-prova escrita: ${progress.assessment ? 'concluída' : 'pendente'}.`));
    const status = el('p', progress.complete ? 'feedback' : 'feedback error', progress.complete ? 'Requisitos concluídos nesta trilha. Informe o nome para preparar o certificado.' : 'Continue pelo curso: complete os testes, os registros escritos do Book e a mini-prova.');
    req.appendChild(status);
    wrap.append(heading, req);
    if (progress.complete) {
      const form = el('section', 'panel no-print');
      const label = el('label', 'field-label', 'Nome para o certificado');
      label.htmlFor = `certificate-name-${course.course_id}`;
      const input = el('input', 'text-input');
      input.id = label.htmlFor;
      input.type = 'text';
      input.autocomplete = 'name';
      input.value = state.certificates[course.course_id]?.name || '';
      const certStatus = el('p', 'status-line');
      const paper = el('section', 'certificate-paper print-document hidden');
      paper.setAttribute('aria-label', 'Certificado de Formação da Vida');
      const print = actionButton('Imprimir ou salvar em PDF', 'button button-secondary', () => window.print());
      print.classList.add('hidden');
      function updatePaper(certificate) {
        const completionDate = new Date(certificate.completedAt || new Date().toISOString());
        const watermark = el('div', 'certificate-watermark');
        watermark.setAttribute('aria-hidden', 'true');
        const wordmark = el('span', 'watermark-eu', 'EU');
        wordmark.appendChild(el('sup', 'watermark-plus', '+'));
        watermark.appendChild(wordmark);
        const signature = el('div', 'certificate-signature');
        signature.append(el('img', 'signature-image', ''), el('strong', '', 'Bruno Vieira'), el('span', '', 'Administrador · CRA-ES 28692'), el('span', '', 'Registro em 22/09/2020'));
        signature.querySelector('img').src = 'assets/bruno-vieira-signature.png';
        signature.querySelector('img').alt = 'Assinatura de Bruno Vieira';
        const verify = el('div', 'certificate-verification');
        verify.append(el('div', '', 'Código de verificação: reservado para geração pelo Apps Script'), el('div', '', 'Página de validação: reservada para o Apps Script'));
        paper.replaceChildren(
          watermark,
          el('p', 'certificate-title', 'Registro de conclusão · trilha de formação'),
          el('h1', '', 'Certificado de Formação da Vida'),
          el('p', 'certificate-track', `Curso: ${course.title}`),
          el('p', '', 'Registramos que'),
          el('p', 'certificate-name', certificate.name),
          el('p', '', 'concluiu as atividades formativas do curso'),
          el('p', 'certificate-course', course.title),
          el('p', 'certificate-workload', `Carga horária estimada: ${Number(course.estimated_workload_hours) || 9} horas · 7 módulos`),
          el('p', 'certificate-date', `Data de conclusão registrada: ${completionDate.toLocaleDateString('pt-BR')}`),
          signature,
          verify,
          el('p', 'certificate-legal', 'Certificado emitido nos termos do art. 42 da Lei nº 9.394/1996 (LDB).'),
          el('p', 'certificate-footnote', 'Registro de conclusão de curso. Não é credencial acadêmica oficial, não equivale a diploma, não implica credenciamento pelo MEC e não habilita ao exercício profissional.')
        );
      }
      const learning = el('section', 'learning-record print-document');
      learning.append(el('p', 'eyebrow', 'REGISTRO DE APRENDIZAGEM · 7 MÓDULOS'), el('h2', '', 'O que foi aprendido em cada módulo'), el('p', '', `Curso: ${course.title}`));
      const list = el('div', 'learning-list');
      course.modules.forEach((module) => {
        const row = el('article', 'learning-row');
        row.append(el('span', 'learning-number', String(module.number).padStart(2, '0')));
        row.append(el('div', '', el('h3', '', module.title), el('p', '', module.outcome)));
        list.appendChild(row);
      });
      learning.appendChild(list);
      learning.appendChild(el('p', 'learning-note', 'Este registro acompanha o certificado de formação e descreve os resultados de aprendizagem do curso selecionado.'));
      const preparedInvitation = contributionInvitation();
      preparedInvitation.classList.remove('no-print');
      preparedInvitation.classList.add('hidden');
      learning.appendChild(preparedInvitation);
      function prepare() {
        const name = input.value.trim();
        if (name.length < 3) { certStatus.textContent = 'Informe um nome com pelo menos 3 caracteres.'; input.focus(); return; }
        recordCompletionDates();
        const current = state.certificates[course.course_id] || {};
        const certificate = { ...current, name, completedAt: current.completedAt || new Date().toISOString(), prepared: true, preparedAt: new Date().toISOString() };
        state.certificates[course.course_id] = certificate;
        persist('Registro de conclusão preparado neste navegador.');
        updatePaper(certificate);
        paper.classList.remove('hidden');
        learning.classList.remove('hidden');
        preparedInvitation.classList.remove('hidden');
        print.classList.remove('hidden');
        certStatus.textContent = 'Certificado preparado. Agora você pode imprimir ou salvar em PDF.';
      }
      const show = actionButton('Preparar certificado', 'button button-primary', prepare);
      input.addEventListener('input', () => {
        const current = state.certificates[course.course_id] || {};
        state.certificates[course.course_id] = { ...current, name: input.value, prepared: false };
        paper.classList.add('hidden'); learning.classList.add('hidden'); preparedInvitation.classList.add('hidden'); print.classList.add('hidden');
        certStatus.textContent = 'O nome foi alterado. Prepare novamente o certificado atualizado.';
        persist();
      });
      form.append(label, input, el('p', 'field-help', 'No acesso temporário, o nome fica só nesta sessão; com conta, fica salvo conforme seu consentimento. O código e a página de validação permanecem reservados para integração futura com Apps Script.'), el('div', 'actions-row no-print'));
      form.querySelector('.actions-row').append(show, print);
      form.appendChild(certStatus);
      preparedInvitation.classList.add('hidden');
      wrap.append(form, paper, learning);
      const savedCertificate = state.certificates[course.course_id];
      if (savedCertificate?.prepared && savedCertificate.name) {
        updatePaper(savedCertificate); paper.classList.remove('hidden'); learning.classList.remove('hidden'); preparedInvitation.classList.remove('hidden'); print.classList.remove('hidden'); certStatus.textContent = 'Certificado preparado. Você pode imprimir ou salvar em PDF.';
      }
    }
    const nav = el('div', 'actions-row no-print');
    nav.append(link('Voltar ao curso', `#curso/${course.course_id}`), link('Voltar à trilha de formação', '#trilha'));
    wrap.appendChild(nav);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderVolume() {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', 'EU+ VIDA · VOLUME FINAL'), el('h1', '', 'Meu volume de Vida'), el('p', '', 'Os dez Books reunidos em um volume. As respostas vêm dos registros de cada curso; acrescente uma síntese final para registrar aprendizados, escolhas e próximos passos da sua vida cotidiana.'));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar volume em PDF', 'button button-primary', () => window.print()), link('Voltar à trilha de formação', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'EU+ VIDA'), el('h2', '', 'Volume da jornada'), el('p', '', 'Um registro pessoal de perguntas, práticas, decisões e aprendizados reunidos ao longo dos dez cursos.'));
    const grid = el('div', 'book-cover-grid');
    grid.append(profileField('Nome (opcional)', 'name', 'Como gostaria de identificar seu volume'), profileField('Contexto / áreas da vida (opcional)', 'context', 'Como identificar este volume'));
    cover.appendChild(grid);
    wrap.appendChild(cover);
    courses.forEach((course, index) => {
      const chapter = el('section', 'volume-chapter print-document');
      chapter.append(el('p', 'eyebrow', `CURSO ${String(index + 1).padStart(2, '0')}`), el('h2', '', course.title), el('p', '', course.summary));
      course.modules.forEach((module) => {
        const entry = el('div', 'book-module');
        entry.append(el('h3', '', `M${module.number} · ${module.title}`), el('p', 'book-prompt', module.book_prompt), el('p', '', bookValue(course.course_id, module.number) || 'Resposta ainda não registrada.'));
        chapter.appendChild(entry);
      });
      const synthesisLabel = el('label', 'field-label', 'Síntese deste curso');
      const synthesisArea = el('textarea', 'text-area');
      synthesisArea.id = `synthesis-${course.course_id}`;
      synthesisArea.value = state.journey[course.course_id] || '';
      synthesisLabel.htmlFor = synthesisArea.id;
      synthesisArea.addEventListener('input', () => { state.journey[course.course_id] = synthesisArea.value; persist(); });
      chapter.append(synthesisLabel, synthesisArea);
      wrap.appendChild(chapter);
    });
    const final = el('section', 'volume-chapter print-document');
    final.append(el('p', 'eyebrow', 'SÍNTESE DA JORNADA'), el('h2', '', 'O que vou levar para os próximos 90 dias?'));
    const prompts = [
      ['O que importa na minha vida cotidiana', 'journeyIdea'],
      ['As evidências mais importantes que reuni', 'journeyEvidence'],
      ['O que mudou na minha rotina — e por quê', 'journeyLearning'],
      ['Três próximos passos, com datas ou sinais de conclusão', 'journeyNext']
    ];
    prompts.forEach(([label, key]) => final.appendChild(textAreaField(label, state.journey[key] || '', 'Escreva sua síntese.', (value) => { state.journey[key] = value; persist(); }, `journey-${key}`)));
    wrap.appendChild(final);
    page.appendChild(wrap);
    setMain(page);
  }

  function render() {
    if (accessMode === 'locked') {
      const page = el('section', 'loading-panel');
      page.append(el('p', 'eyebrow', document.title.split('—')[0].trim().toUpperCase()), el('h1', '', 'Confirme seu e-mail para acessar'), el('p', '', 'A trilha só será liberada depois da validação do código temporário enviado ao seu e-mail. Não haverá cobranças.'));
      setMain(page);
      return;
    }
    if (!courses.length) {
      const page = el('section', 'loading-panel');
      page.append(el('p', 'eyebrow', 'EU+'), el('h1', '', 'Preparando sua trilha'), el('p', '', 'Os cursos e materiais estão sendo carregados.'));
      setMain(page);
      return;
    }
    document.querySelectorAll('[data-nav]').forEach((item) => {
      const current = item.dataset.nav === (location.hash.startsWith('#volume') ? 'volume' : 'trilha');
      if (current) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
    const parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    if (parts[0] === 'volume') { renderVolume(); return; }
    if (parts[0] === 'curso' && parts[1]) {
      const course = courseById(parts[1]);
      if (!course) { renderHome(); return; }
      if (parts[2] === 'modulo' && parts[3]) {
        const module = course.modules.find((item) => item.number === Number(parts[3]));
        if (module) { renderModule(course, module); return; }
      }
      renderCourse(course);
      return;
    }
    if (parts[0] === 'book' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderBook(course); return; }
    }
    if (parts[0] === 'prova' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderAssessment(course); return; }
    }
    if (parts[0] === 'certificado' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderCertificate(course); return; }
    }
    renderHome();
  }

  const exportButton = document.getElementById('export-backup');
  const clearButton = document.getElementById('clear-data');
  function clearLearningState(reason) {
    state = emptyState();
    if (reason) saveStatus.textContent = reason;
    render();
    dispatchLearningChange('identity-clear', true);
    return true;
  }
  function updateAccountControls() {
    exportButton.hidden = accessMode !== 'account';
    clearButton.hidden = accessMode !== 'account';
    saveStatus.textContent = accessMode === 'account' ? 'Seu andamento é associado à conta EU+ após o consentimento.' : accessMode === 'temporary' ? 'Andamento disponível apenas nesta sessão; não é salvo.' : 'Valide seu e-mail para acessar a trilha.';
  }
  exportButton.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), app: 'EU+ Vida', state: getLearningState() }, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'euplus-vida-meu-progresso.json';
    a.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = 'Cópia do progresso baixada para este dispositivo.';
  });
  clearButton.addEventListener('click', () => {
    if (!window.confirm('Apagar o andamento desta sessão? Isso não apaga os dados da sua conta EU+ nem cópias legadas deste navegador.')) return;
    state = emptyState();
    saveStatus.textContent = 'A cópia local foi apagada; o progresso da conta permanece.';
    render();
    dispatchLearningChange('clear-data', true);
  });
  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('#app textarea, #app input[type="text"]').forEach((field) => {
      const mirror = el('div', 'print-value', field.value || ' ');
      field.insertAdjacentElement('afterend', mirror);
      field.classList.add('print-value-source');
    });
  });
  window.addEventListener('afterprint', () => {
    document.querySelectorAll('.print-value').forEach((element) => element.remove());
    document.querySelectorAll('.print-value-source').forEach((field) => field.classList.remove('print-value-source'));
  });
  window.addEventListener('hashchange', () => {
    if (saveStatus.textContent.includes('Teste aprovado')) saveStatus.textContent = accessMode === 'account' ? 'Seu andamento está associado à sua conta.' : 'Andamento disponível apenas nesta sessão.';
    render();
  });
  let curriculumLoading = false;
  let curriculumLoaded = false;
  function syncCourseList() {
    return courses.map((course) => ({
      course_id: course.course_id,
      modules: (Array.isArray(course.modules) ? course.modules : []).map((module) => ({ number: module.number, leadership_profile_tool: module.leadership_profile_tool === true })),
      final_assessment: { rubric: Array.isArray(course.final_assessment && course.final_assessment.rubric) ? course.final_assessment.rubric.map(() => true) : [] }
    }));
  }
  function normalizeLegacyState(legacy) {
    return EUPlusProgress.migrateQuizState(legacy, QUIZ_REORDER);
  }
  window.EUPlusFrontStagingBridge = {
    getCourses: function () { return syncCourseList(); },
    getProgress: function (course) { return window.EUPlusCourseSyncProgress.deriveCourseMarkers(course, state, 'vida'); },
    getLearningState: getLearningState,
    clearLearningState: clearLearningState,
    replaceLearningState: replaceLearningState,
    getMode: function () { return accessMode; },
    normalizeLegacy: normalizeLegacyState
  };
  function loadCurriculum() {
    if (accessMode === 'locked' || curriculumLoading) return;
    if (curriculumLoaded) { render(); return; }
    curriculumLoading = true;
    fetch('./data/cursos.json')
      .then((response) => { if (!response.ok) throw new Error('Não foi possível carregar o manifesto dos cursos.'); return response.json(); })
      .then(async (manifest) => {
        if (!Array.isArray(manifest) || manifest.length !== 10) throw new Error('A trilha precisa conter os 10 cursos previstos.');
        courses = await Promise.all(manifest.map(async (course) => {
          if (!Array.isArray(course.module_files) || course.module_files.length !== 7) throw new Error(`${course.course_id} precisa apontar para os sete arquivos de módulo.`);
          const modules = await Promise.all(course.module_files.map(async (file, index) => {
            const response = await fetch(`./data/${file}`);
            if (!response.ok) throw new Error(`Não foi possível carregar ${course.course_id}, módulo ${index + 1}.`);
            const module = await response.json();
            if (module.number !== index + 1) throw new Error(`A ordem dos arquivos de ${course.course_id} está inconsistente.`);
            return module;
          }));
          return { ...course, modules };
        }));
        curriculumLoaded = true;
        curriculumLoading = false;
        render();
      })
      .catch((error) => {
        curriculumLoading = false;
        const panel = el('section', 'loading-panel');
        panel.append(el('p', 'eyebrow', 'EU+ VIDA'), el('h1', '', 'Não foi possível abrir os cursos'), el('p', '', `${error.message} Se você abriu o arquivo diretamente, inicie um servidor local conforme as instruções do README.`), link('Recarregar', '#trilha'));
        setMain(panel);
      });
  }
  window.addEventListener('euplus:access-mode-changed', (event) => {
    const detail = event.detail || {};
    if (detail.frontId && detail.frontId !== 'vida') return;
    const nextMode = detail.mode === 'account' || detail.mode === 'temporary' ? detail.mode : 'locked';
    const nextIdentity = typeof detail.identityKey === 'string' ? detail.identityKey : '';
    if (accessMode === 'account' && nextMode !== 'account') {
      clearLearningState('A sessão da conta foi encerrada; o estado local foi limpo.');
      accountIdentity = null;
    } else if (nextMode === 'account' && accountIdentity && nextIdentity && accountIdentity !== nextIdentity) {
      clearLearningState('A conta ativa mudou; o estado anterior foi removido.');
    }
    if (nextMode === 'account') accountIdentity = nextIdentity || accountIdentity;
    accessMode = nextMode;
    updateAccountControls();
    // clearLearningState() may render while the previous mode is still active.
    // Render again after committing the new mode so logout/expiration cannot leave
    // a previously visible Book (or any other learning screen) in the main area.
    render();
    if (accessMode === 'account' && detail.isNewAccount === true) saveStatus.textContent = 'Andamento local pronto; sincronização da conta pendente.';
    if (accessMode === 'temporary') saveStatus.textContent = 'Andamento disponível apenas nesta sessão; não é salvo.';
    loadCurriculum();
  });
  updateAccountControls();
  render();
  window.dispatchEvent(new CustomEvent('euplus:front-ready'));
})();
